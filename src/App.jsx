import { useState, useEffect } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';
import './App.css';

const API_URL = 'http://localhost:3000';

const getProductImage = (product) => {
  const customUrl =
    typeof product.images?.[0] === 'string'
      ? product.images[0]
      : product.images?.[0]?.url;

  if (customUrl) return customUrl;

  const text = `${product.name || ''} ${product.category?.name || ''}`.toLowerCase();
  if (text.includes('laptop') || text.includes('pc')) {
    return 'https://images.unsplash.com/photo-1603302576837-37561b2e2302?w=600&auto=format&fit=crop&q=80';
  }
  if (text.includes('keyboard')) {
    return 'https://images.unsplash.com/photo-1595225476474-87563907a212?w=600&auto=format&fit=crop&q=80';
  }
  if (text.includes('mouse')) {
    return 'https://images.unsplash.com/photo-1527814050087-3793815479db?w=600&auto=format&fit=crop&q=80';
  }
  if (text.includes('headphone') || text.includes('headset') || text.includes('audio')) {
    return 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80';
  }
  return 'https://images.unsplash.com/photo-1498049794561-7780e7231661?w=600&auto=format&fit=crop&q=80';
};

const getDiscountedPrice = (price, discount = 0) => {
  const base = Number(price) || 0;
  const pct = Number(discount) || 0;
  return base - (base * pct) / 100;
};

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [user, setUser] = useState(
    JSON.parse(localStorage.getItem('user') || 'null')
  );
  const [activeTab, setActiveTab] = useState('shop');
  const [toasts, setToasts] = useState([]);

  // Auth State
  const [authMode, setAuthMode] = useState('login'); // login | register | forgot | reset
  const [authForm, setAuthForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'CUSTOMER',
    resetToken: '',
    newPassword: '',
  });

  // Catalog & Filter State
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [minDiscount, setMinDiscount] = useState('');
  const [maxDiscount, setMaxDiscount] = useState('');
  const [page, setPage] = useState(1);

  // Cart & Orders State
  const [cart, setCart] = useState({ items: [], totalAmount: 0, totalItems: 0 });
  const [orders, setOrders] = useState([]);

  // Admin/Seller Forms
  const [catName, setCatName] = useState('');
  const [prodForm, setProdForm] = useState({
    name: '',
    description: '',
    price: '',
    discount: '0',
    stock: '',
    categoryId: '',
    imageUrl: '',
    variationName: 'Size',
    variationValue: 'Standard',
  });

  // Helper to show notifications
  const addToast = (msg) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, msg }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  };

  // Axios instance with JWT Bearer header & 401 auto-logout interceptor
  const api = axios.create({
    baseURL: API_URL,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  api.interceptors.response.use(
    (response) => response,
    (error) => {
      if (error.response?.status === 401 && token) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        setToken('');
        setUser(null);
        setActiveTab('auth');
        addToast('🔒 Session expired. Please log in again.');
      }
      return Promise.reject(error);
    }
  );

  // 1. Initialize Socket.IO Real-Time Listeners
  useEffect(() => {
    const socket = io(API_URL, { withCredentials: true });

    socket.on('connect', () => {
      console.log('Connected to Socket.IO server:', socket.id);
    });

    socket.on('stock-alert', (data) => {
      addToast(`📦 Stock Alert: ${data.message}`);
      fetchProducts();
    });

    socket.on('admin-order-alert', (data) => {
      if (user?.role === 'ADMIN' || user?.role === 'SELLER') {
        addToast(`🔔 Admin Alert: ${data.message}`);
        fetchOrders();
      }
    });

    if (user?.id) {
      socket.on(`user-${user.id}-order`, (data) => {
        addToast(`🚚 Order Update: ${data.message}`);
        fetchOrders();
      });
    }

    return () => socket.disconnect();
  }, [user]);

  // 2. Load initial data & re-fetch on filter changes
  useEffect(() => {
    fetchCategories();
    fetchProducts();
    if (token) {
      fetchCart();
      fetchOrders();
    }
  }, [token, search, selectedCategory, minDiscount, maxDiscount, page]);

  // API Calls
  const fetchCategories = async () => {
    try {
      const res = await api.get('/categories');
      setCategories(Array.isArray(res.data) ? res.data : res.data.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchProducts = async () => {
    try {
      const params = { page, limit: 8 };
      if (search) params.search = search;
      if (selectedCategory) params.categoryId = selectedCategory;
      if (minDiscount !== '') params.minDiscount = minDiscount;
      if (maxDiscount !== '') params.maxDiscount = maxDiscount;

      const res = await api.get('/products', { params });
      const list = Array.isArray(res.data)
        ? res.data
        : res.data.data || res.data.products || [];
      setProducts(list);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchCart = async () => {
    try {
      const res = await api.get('/cart');
      setCart(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchOrders = async () => {
    try {
      const res = await api.get('/orders');
      setOrders(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error(err);
    }
  };

  // Auth Handlers
  const handleAuth = async (e) => {
    e.preventDefault();
    try {
      if (authMode === 'login') {
        const res = await api.post('/auth/login', {
          email: authForm.email,
          password: authForm.password,
        });
        const jwt = res.data.accessToken || res.data.access_token;
        const loggedUser = res.data.user || {
          id: res.data.id,
          name: authForm.email.split('@')[0],
          email: authForm.email,
          role: res.data.role || 'CUSTOMER',
        };
        localStorage.setItem('token', jwt);
        localStorage.setItem('user', JSON.stringify(loggedUser));
        setToken(jwt);
        setUser(loggedUser);
        setActiveTab('shop');
        addToast(`✅ Welcome back, ${loggedUser.name || loggedUser.email}!`);
      } else if (authMode === 'register') {
        await api.post('/auth/register', {
          name: authForm.name,
          email: authForm.email,
          password: authForm.password,
          role: authForm.role,
        });
        addToast('✅ Registered successfully! Please log in.');
        setAuthMode('login');
      } else if (authMode === 'forgot') {
        const res = await api.post('/auth/forgot-password', {
          email: authForm.email,
        });
        addToast(
          `🔑 Reset triggered! Check response or token: ${res.data.resetToken || 'Sent'}`
        );
        if (res.data.resetToken) {
          setAuthForm({ ...authForm, resetToken: res.data.resetToken });
        }
        setAuthMode('reset');
      } else if (authMode === 'reset') {
        await api.post('/auth/reset-password', {
          token: authForm.resetToken,
          newPassword: authForm.newPassword,
        });
        addToast('✅ Password reset complete! Log in with your new password.');
        setAuthMode('login');
      }
    } catch (err) {
      addToast(`❌ ${err.response?.data?.message || 'Authentication error'}`);
    }
  };

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout');
    } catch (_) {}
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken('');
    setUser(null);
    setCart({ items: [], totalAmount: 0, totalItems: 0 });
    setOrders([]);
    setActiveTab('auth');
    addToast('👋 Logged out.');
  };

  // Cart Actions
  const addToCart = async (productId) => {
    if (!token) {
      setActiveTab('auth');
      return addToast('🔒 Please log in to add items to your cart.');
    }
    try {
      const res = await api.post('/cart/items', { productId, quantity: 1 });
      setCart(res.data);
      addToast('🛒 Added to cart!');
    } catch (err) {
      addToast(`❌ ${err.response?.data?.message || 'Could not add to cart'}`);
    }
  };

  const updateCartItem = async (itemId, quantity) => {
    try {
      const res = await api.patch(`/cart/items/${itemId}`, { quantity });
      setCart(res.data);
    } catch (err) {
      addToast(`❌ ${err.response?.data?.message || 'Error updating quantity'}`);
    }
  };

  const removeCartItem = async (itemId) => {
    try {
      const res = await api.delete(`/cart/items/${itemId}`);
      setCart(res.data);
      addToast('🗑️ Item removed');
    } catch (err) {
      addToast('❌ Failed to remove item');
    }
  };

  const placeOrder = async () => {
    try {
      const res = await api.post('/orders');
      addToast(`🎉 Order #${res.data.id.slice(0, 8)} placed!`);
      fetchCart();
      fetchOrders();
      fetchProducts();
      setActiveTab('orders');
    } catch (err) {
      addToast(`❌ ${err.response?.data?.message || 'Failed to place order'}`);
    }
  };

  // Order & Stripe Payment Actions
  const startStripeCheckout = async (orderId) => {
    try {
      const res = await api.post('/payments/checkout', { orderId });
      if (res.data.checkoutUrl) {
        window.open(res.data.checkoutUrl, '_blank');
      } else {
        addToast('✅ Checkout session created!');
      }
      fetchOrders();
    } catch (err) {
      addToast(
        `⚠️ Stripe API Key Note: ${err.response?.data?.message || 'Use Simulate Payment button for local testing'}`
      );
    }
  };

  const simulatePayment = async (orderId, status) => {
    try {
      await api.post(`/payments/${orderId}/confirm-${status}`);
      addToast(
        status === 'success'
          ? '💳 Payment marked COMPLETED!'
          : '⚠️ Payment marked FAILED!'
      );
      fetchOrders();
    } catch (err) {
      addToast(`❌ ${err.response?.data?.message || 'Payment action failed'}`);
    }
  };

  const refundOrder = async (orderId) => {
    try {
      await api.post(`/payments/${orderId}/refund`);
      addToast('💸 Order refunded & product stock restored!');
      fetchOrders();
      fetchProducts();
    } catch (err) {
      addToast(`❌ ${err.response?.data?.message || 'Refund failed'}`);
    }
  };

  const cancelOrder = async (orderId) => {
    try {
      await api.patch(`/orders/${orderId}/cancel`);
      addToast('🚫 Order cancelled & stock restored.');
      fetchOrders();
      fetchProducts();
    } catch (err) {
      addToast(`❌ ${err.response?.data?.message || 'Cancel failed'}`);
    }
  };

  const updateOrderStatus = async (orderId, status) => {
    try {
      await api.patch(`/orders/${orderId}/status`, { status });
      addToast(`✅ Order updated to ${status}`);
      fetchOrders();
    } catch (err) {
      addToast(`❌ ${err.response?.data?.message || 'Status update failed'}`);
    }
  };

  // Admin / Seller Management
  const createCategory = async (e) => {
    e.preventDefault();
    try {
      const slug = catName
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

      await api.post('/categories', { name: catName, slug });
      setCatName('');
      fetchCategories();
      addToast('✅ Category created!');
    } catch (err) {
      addToast(`❌ ${err.response?.data?.message || 'Failed to create category'}`);
    }
  };

  const createProduct = async (e) => {
    e.preventDefault();
    if (!prodForm.categoryId) {
      return addToast('❌ Please select a category first.');
    }
    try {
      const payload = {
        name: prodForm.name,
        description: prodForm.description,
        price: parseFloat(prodForm.price),
        discount: parseFloat(prodForm.discount) || 0,
        stock: parseInt(prodForm.stock, 10),
        categoryId: prodForm.categoryId,
        images: prodForm.imageUrl ? [{ url: prodForm.imageUrl }] : undefined,
        variations: prodForm.variationValue
          ? [
              {
                name: prodForm.variationName,
                value: prodForm.variationValue,
                priceModifier: 0,
              },
            ]
          : undefined,
      };
      await api.post('/products', payload);
      setProdForm({
        name: '',
        description: '',
        price: '',
        discount: '0',
        stock: '',
        categoryId: '',
        imageUrl: '',
        variationName: 'Size',
        variationValue: 'Standard',
      });
      fetchProducts();
      addToast('✅ Product published!');
    } catch (err) {
      addToast(`❌ ${err.response?.data?.message || 'Failed to create product'}`);
    }
  };

  const deleteProduct = async (id) => {
    try {
      await api.delete(`/products/${id}`);
      fetchProducts();
      addToast('🗑️ Product deleted.');
    } catch (err) {
      addToast(`❌ ${err.response?.data?.message || 'Delete failed'}`);
    }
  };

  const clearDiscountFilter = () => {
    setMinDiscount('');
    setMaxDiscount('');
    setPage(1);
  };

  return (
    <div className="app-container">
      {/* Real-time Socket.IO Toast Notifications */}
      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.msg}
          </div>
        ))}
      </div>

      {/* Top Navigation */}
      <header className="navbar">
        <div className="brand">⚡ NexStore E-Commerce</div>
        <div className="nav-links">
          <button
            className={`tab-btn ${activeTab === 'shop' ? 'active' : ''}`}
            onClick={() => setActiveTab('shop')}
          >
            🛍️ Shop ({products.length})
          </button>

          {token && (
            <>
              <button
                className={`tab-btn ${activeTab === 'cart' ? 'active' : ''}`}
                onClick={() => setActiveTab('cart')}
              >
                🛒 Cart ({cart.totalItems || 0})
              </button>
              <button
                className={`tab-btn ${activeTab === 'orders' ? 'active' : ''}`}
                onClick={() => setActiveTab('orders')}
              >
                📦 Orders ({orders.length})
              </button>
            </>
          )}

          {token && (user?.role === 'ADMIN' || user?.role === 'SELLER') && (
            <button
              className={`tab-btn ${activeTab === 'admin' ? 'active' : ''}`}
              onClick={() => setActiveTab('admin')}
            >
              ⚙️ Manage Store
            </button>
          )}

          {!token ? (
            <button
              className={`tab-btn ${activeTab === 'auth' ? 'active' : ''}`}
              onClick={() => setActiveTab('auth')}
            >
              🔑 Login / Register
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span className="role-badge">{user?.role || 'USER'}</span>
              <button className="btn danger" onClick={handleLogout}>
                Logout
              </button>
            </div>
          )}
        </div>
      </header>

      {/* TAB 1: SHOP & PRODUCT CATALOG */}
      {activeTab === 'shop' && (
        <div>
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: '10px' }}>
            <input
              type="text"
              placeholder="🔍 Search products by name..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              style={{ flex: 1, minWidth: '200px' }}
            />
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            {/* Discount Range Filter */}
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <input
                type="number"
                min="0"
                max="99"
                placeholder="Min % off"
                value={minDiscount}
                onChange={(e) => {
                  setMinDiscount(e.target.value);
                  setPage(1);
                }}
                style={{ width: '95px' }}
              />
              <span style={{ color: '#94a3b8' }}>–</span>
              <input
                type="number"
                min="0"
                max="99"
                placeholder="Max % off"
                value={maxDiscount}
                onChange={(e) => {
                  setMaxDiscount(e.target.value);
                  setPage(1);
                }}
                style={{ width: '95px' }}
              />
              {(minDiscount !== '' || maxDiscount !== '') && (
                <button
                  className="btn secondary"
                  onClick={clearDiscountFilter}
                  title="Clear discount range"
                >
                  ✕
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <button
                className="btn secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                ◀ Prev
              </button>
              <span>Page {page}</span>
              <button
                className="btn secondary"
                onClick={() => setPage((p) => p + 1)}
              >
                Next ▶
              </button>
            </div>
          </div>

          {products.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '40px' }}>
              <h3>No products found</h3>
              <p style={{ color: '#94a3b8', marginTop: '8px' }}>
                Try clearing your filters or log in as an Admin/Seller to add products.
              </p>
            </div>
          ) : (
            <div className="grid">
              {products.map((p) => {
                const imgUrl = getProductImage(p);
                const discountPct = Number(p.discount) || 0;
                const finalPrice = getDiscountedPrice(p.price, discountPct);

                return (
                  <div key={p.id} className="card" style={{ position: 'relative' }}>
                    {discountPct > 0 && (
                      <span
                        style={{
                          position: 'absolute',
                          top: '14px',
                          right: '14px',
                          background: '#ef4444',
                          color: '#fff',
                          fontWeight: '700',
                          fontSize: '0.78rem',
                          padding: '4px 9px',
                          borderRadius: '999px',
                          zIndex: 2,
                        }}
                      >
                        -{discountPct}% OFF
                      </span>
                    )}

                    <div>
                      <img src={imgUrl} alt={p.name} className="product-img" />
                      <div
                        style={{
                          marginTop: '12px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <span className={`stock-tag ${p.stock <= 0 ? 'out' : ''}`}>
                          {p.stock > 0 ? `${p.stock} in stock` : 'Out of Stock'}
                        </span>
                        {p.category?.name && (
                          <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                            {p.category.name}
                          </span>
                        )}
                      </div>
                      <h3 style={{ marginTop: '8px' }}>{p.name}</h3>
                      <p style={{ color: '#94a3b8', fontSize: '0.88rem', marginTop: '4px' }}>
                        {p.description}
                      </p>
                      {p.variations?.length > 0 && (
                        <p style={{ fontSize: '0.78rem', color: '#cbd5e1', marginTop: '6px' }}>
                          Option:{' '}
                          {p.variations.map((v) => `${v.name}: ${v.value}`).join(', ')}
                        </p>
                      )}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginTop: '14px',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        <span className="price">${finalPrice.toFixed(2)}</span>
                        {discountPct > 0 && (
                          <span
                            style={{
                              fontSize: '0.8rem',
                              color: '#94a3b8',
                              textDecoration: 'line-through',
                            }}
                          >
                            ${Number(p.price).toFixed(2)}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          className="btn"
                          disabled={p.stock <= 0}
                          onClick={() => addToCart(p.id)}
                        >
                          + Add to Cart
                        </button>
                        {(user?.role === 'ADMIN' || user?.role === 'SELLER') && (
                          <button
                            className="btn danger"
                            onClick={() => deleteProduct(p.id)}
                          >
                            🗑️
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SHOPPING CART */}
      {activeTab === 'cart' && (
        <div>
          <h2 style={{ marginBottom: '16px' }}>🛒 Your Shopping Cart</h2>
          {!cart.items || cart.items.length === 0 ? (
            <div className="card">Your cart is currently empty.</div>
          ) : (
            <div>
              {cart.items.map((item) => (
                <div
                  key={item.id}
                  className="order-row"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <h4>{item.product?.name}</h4>
                    <p style={{ color: '#94a3b8', fontSize: '0.9rem' }}>
                      ${Number(item.product?.price).toFixed(2)} each
                      {item.product?.discount > 0 && ` (-${item.product.discount}% off)`}
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <button
                      className="btn secondary"
                      onClick={() =>
                        item.quantity > 1
                          ? updateCartItem(item.id, item.quantity - 1)
                          : removeCartItem(item.id)
                      }
                    >
                      -
                    </button>
                    <span style={{ fontWeight: 'bold' }}>{item.quantity}</span>
                    <button
                      className="btn secondary"
                      onClick={() => updateCartItem(item.id, item.quantity + 1)}
                    >
                      +
                    </button>
                    <button
                      className="btn danger"
                      onClick={() => removeCartItem(item.id)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}

              <div
                className="card"
                style={{
                  marginTop: '20px',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <h3>Total: ${Number(cart.totalAmount || 0).toFixed(2)}</h3>
                  <p style={{ color: '#94a3b8', fontSize: '0.85rem' }}>
                    Stock is automatically verified and deducted upon placing order.
                  </p>
                </div>
                <button className="btn success" onClick={placeOrder}>
                  ✅ Place Order Now
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ORDERS & STRIPE PAYMENTS */}
      {activeTab === 'orders' && (
        <div>
          <h2 style={{ marginBottom: '16px' }}>📦 Orders & Payment Management</h2>
          {orders.length === 0 ? (
            <div className="card">No orders placed yet.</div>
          ) : (
            orders.map((o) => (
              <div key={o.id} className="order-row">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '10px',
                    marginBottom: '12px',
                  }}
                >
                  <div>
                    <strong>Order #{o.id.slice(0, 8)}</strong>
                    <span
                      style={{
                        color: '#94a3b8',
                        fontSize: '0.85rem',
                        marginLeft: '10px',
                      }}
                    >
                      {new Date(o.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <span className="status-pill">Order: {o.status}</span>
                    <span className="status-pill">Payment: {o.paymentStatus}</span>
                    <span className="price" style={{ fontSize: '1.1rem' }}>
                      ${Number(o.totalAmount).toFixed(2)}
                    </span>
                  </div>
                </div>

                {/* Order Items */}
                <div style={{ fontSize: '0.9rem', color: '#cbd5e1', marginBottom: '14px' }}>
                  {o.items?.map((i) => (
                    <div key={i.id}>
                      • {i.product?.name || 'Product'} × {i.quantity} ($
                      {Number(i.price).toFixed(2)})
                    </div>
                  ))}
                </div>

                {/* Actions for Customer & Admin */}
                <div
                  style={{
                    display: 'flex',
                    gap: '10px',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                  }}
                >
                  {o.status !== 'CANCELLED' && o.paymentStatus !== 'COMPLETED' && (
                    <>
                      <button
                        className="btn"
                        onClick={() => startStripeCheckout(o.id)}
                      >
                        💳 Stripe Checkout
                      </button>
                      <button
                        className="btn success"
                        onClick={() => simulatePayment(o.id, 'success')}
                      >
                        ⚡ Simulate Paid
                      </button>
                      <button
                        className="btn secondary"
                        onClick={() => simulatePayment(o.id, 'failed')}
                      >
                        ⚠️ Simulate Failed
                      </button>
                    </>
                  )}

                  {o.paymentStatus === 'COMPLETED' && (
                    <button
                      className="btn danger"
                      onClick={() => refundOrder(o.id)}
                    >
                      💸 Refund Payment
                    </button>
                  )}

                  {o.status !== 'CANCELLED' &&
                    o.status !== 'SHIPPED' &&
                    o.status !== 'DELIVERED' && (
                      <button
                        className="btn danger"
                        onClick={() => cancelOrder(o.id)}
                      >
                        🚫 Cancel Order
                      </button>
                    )}

                  {/* Admin / Seller Fulfillment Status Dropdown */}
                  {(user?.role === 'ADMIN' || user?.role === 'SELLER') &&
                    o.status !== 'CANCELLED' && (
                      <select
                        value={o.status}
                        onChange={(e) => updateOrderStatus(o.id, e.target.value)}
                      >
                        <option value="PENDING">PENDING</option>
                        <option value="PROCESSING">PROCESSING</option>
                        <option value="SHIPPED">SHIPPED</option>
                        <option value="DELIVERED">DELIVERED</option>
                      </select>
                    )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 4: ADMIN / SELLER STORE MANAGEMENT */}
      {activeTab === 'admin' && (
        <div
          className="grid"
          style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}
        >
          <form className="card" onSubmit={createCategory}>
            <h3>➕ Create Product Category</h3>
            <div className="input-group">
              <label>Category Name</label>
              <input
                required
                placeholder="e.g., Gaming Laptops, Audio, Accessories"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
              />
            </div>
            <button type="submit" className="btn">
              Save Category
            </button>
          </form>

          <form className="card" onSubmit={createProduct}>
            <h3>📦 Create New Product</h3>
            <div className="input-group">
              <label>Product Name</label>
              <input
                required
                placeholder="e.g., Wireless Mechanical Keyboard"
                value={prodForm.name}
                onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
              />
            </div>
            <div className="input-group">
              <label>Description</label>
              <textarea
                required
                placeholder="Hot-swappable RGB mechanical keyboard"
                value={prodForm.description}
                onChange={(e) =>
                  setProdForm({ ...prodForm, description: e.target.value })
                }
              />
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <div className="input-group" style={{ flex: 1 }}>
                <label>Price ($)</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  placeholder="89.99"
                  value={prodForm.price}
                  onChange={(e) => setProdForm({ ...prodForm, price: e.target.value })}
                />
              </div>
              <div className="input-group" style={{ flex: 1 }}>
                <label>Discount (%)</label>
                <input
                  type="number"
                  min="0"
                  max="99"
                  step="1"
                  placeholder="0"
                  value={prodForm.discount}
                  onChange={(e) =>
                    setProdForm({ ...prodForm, discount: e.target.value })
                  }
                />
              </div>
              <div className="input-group" style={{ flex: 1 }}>
                <label>Initial Stock</label>
                <input
                  required
                  type="number"
                  placeholder="25"
                  value={prodForm.stock}
                  onChange={(e) => setProdForm({ ...prodForm, stock: e.target.value })}
                />
              </div>
            </div>

            {prodForm.price && Number(prodForm.discount) > 0 && (
              <p style={{ fontSize: '0.82rem', color: '#4ade80', marginBottom: '10px' }}>
                Final discounted price: $
                {getDiscountedPrice(prodForm.price, prodForm.discount).toFixed(2)} (
                {prodForm.discount}% off)
              </p>
            )}

            <div className="input-group">
              <label>Category</label>
              <select
                required
                value={prodForm.categoryId}
                onChange={(e) =>
                  setProdForm({ ...prodForm, categoryId: e.target.value })
                }
              >
                <option value="">Select Category (Required)</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="input-group">
              <label>Image URL (or pick a quick preset)</label>
              <input
                placeholder="https://images.unsplash.com/..."
                value={prodForm.imageUrl}
                onChange={(e) =>
                  setProdForm({ ...prodForm, imageUrl: e.target.value })
                }
              />
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '4px' }}>
                {[
                  { label: '💻 Laptop', url: 'https://images.unsplash.com/photo-1603302576837-37561b2e2302?w=600&auto=format&fit=crop&q=80' },
                  { label: '⌨️ Keyboard', url: 'https://images.unsplash.com/photo-1595225476474-87563907a212?w=600&auto=format&fit=crop&q=80' },
                  { label: '🖱️ Mouse', url: 'https://images.unsplash.com/photo-1527814050087-3793815479db?w=600&auto=format&fit=crop&q=80' },
                  { label: '🎧 Headset', url: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="btn secondary"
                    style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                    onClick={() => setProdForm({ ...prodForm, imageUrl: preset.url })}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <div className="input-group" style={{ flex: 1 }}>
                <label>Variation Type</label>
                <input
                  placeholder="Color / Size"
                  value={prodForm.variationName}
                  onChange={(e) =>
                    setProdForm({ ...prodForm, variationName: e.target.value })
                  }
                />
              </div>
              <div className="input-group" style={{ flex: 1 }}>
                <label>Variation Value</label>
                <input
                  placeholder="Midnight Black"
                  value={prodForm.variationValue}
                  onChange={(e) =>
                    setProdForm({ ...prodForm, variationValue: e.target.value })
                  }
                />
              </div>
            </div>
            <button type="submit" className="btn success">
              🚀 Publish Product
            </button>
          </form>
        </div>
      )}

      {/* TAB 5: AUTHENTICATION (LOGIN / REGISTER / FORGOT PASSWORD) */}
      {activeTab === 'auth' && (
        <div className="form-box">
          <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
            <button
              className={`tab-btn ${authMode === 'login' ? 'active' : ''}`}
              onClick={() => setAuthMode('login')}
            >
              Login
            </button>
            <button
              className={`tab-btn ${authMode === 'register' ? 'active' : ''}`}
              onClick={() => setAuthMode('register')}
            >
              Register
            </button>
            <button
              className={`tab-btn ${authMode === 'forgot' ? 'active' : ''}`}
              onClick={() => setAuthMode('forgot')}
            >
              Forgot Password
            </button>
          </div>

          <form onSubmit={handleAuth}>
            {authMode === 'register' && (
              <>
                <div className="input-group">
                  <label>Full Name</label>
                  <input
                    required
                    placeholder="Hamza Tahir"
                    value={authForm.name}
                    onChange={(e) =>
                      setAuthForm({ ...authForm, name: e.target.value })
                    }
                  />
                </div>
                <div className="input-group">
                  <label>Account Role (RBAC Testing)</label>
                  <select
                    value={authForm.role}
                    onChange={(e) =>
                      setAuthForm({ ...authForm, role: e.target.value })
                    }
                  >
                    <option value="CUSTOMER">CUSTOMER (Buy & Order)</option>
                    <option value="SELLER">SELLER (Manage Products & Orders)</option>
                    <option value="ADMIN">ADMIN (Full System Control)</option>
                  </select>
                </div>
              </>
            )}

            {authMode !== 'reset' && (
              <div className="input-group">
                <label>Email Address</label>
                <input
                  required
                  type="email"
                  placeholder="user@example.com"
                  value={authForm.email}
                  onChange={(e) =>
                    setAuthForm({ ...authForm, email: e.target.value })
                  }
                />
              </div>
            )}

            {(authMode === 'login' || authMode === 'register') && (
              <div className="input-group">
                <label>Password</label>
                <input
                  required
                  type="password"
                  placeholder="••••••••"
                  value={authForm.password}
                  onChange={(e) =>
                    setAuthForm({ ...authForm, password: e.target.value })
                  }
                />
              </div>
            )}

            {authMode === 'reset' && (
              <>
                <div className="input-group">
                  <label>Reset Token</label>
                  <input
                    required
                    placeholder="Paste reset token"
                    value={authForm.resetToken}
                    onChange={(e) =>
                      setAuthForm({ ...authForm, resetToken: e.target.value })
                    }
                  />
                </div>
                <div className="input-group">
                  <label>New Password</label>
                  <input
                    required
                    type="password"
                    placeholder="New strong password"
                    value={authForm.newPassword}
                    onChange={(e) =>
                      setAuthForm({ ...authForm, newPassword: e.target.value })
                    }
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              className="btn"
              style={{ width: '100%', marginTop: '10px' }}
            >
              {authMode === 'login' && 'Sign In'}
              {authMode === 'register' && 'Create Account'}
              {authMode === 'forgot' && 'Get Reset Token'}
              {authMode === 'reset' && 'Update Password'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}