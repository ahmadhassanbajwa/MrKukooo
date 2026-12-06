import React, { useState, useEffect, useRef, useCallback, Suspense, Component } from 'react';
import { 
  isSupabaseConfigured,
  getAuthenticatedStaffRole,
  getCachedStaffAuth,
  clearCachedStaffAuth,
  isTransientAuthError,
  subscribeToAuthSessionChanges,
  getTodayDateRange,
  signOutStaff,
  seedDatabaseIfEmpty,
  INITIAL_CATEGORIES,
  INITIAL_HOMEPAGE_SECTIONS,
  INITIAL_BRANCHES,
  getCategories,
  saveCategory,
  reorderCategories as saveCategoryOrder,
  deleteCategory,
  getProducts,
  saveProduct,
  deleteProduct,
  getOffers,
  saveOffer,
  deleteOffer,
  getOrders,
  getAddons,
  saveAddon,
  deleteAddon,
  placeOrderInDB,
  updateOrderStatusInDB,
  updateOrderDetailsInDB,
  subscribeToOrders,
  getHomepageSections,
  saveHomepageSection,
  deleteHomepageSection,
  deleteOrderInDB,
  getBranches,
  saveBranch,
  deleteBranch,
  subscribeToProducts,
  updateProductStock,
  getIngredients,
  saveIngredient,
  deleteIngredient,
  updateIngredientStock,
  subscribeToIngredients,
  getArchivedAnalytics,
  archiveOrderAnalytics,
  deleteArchivedAnalytics,
  clearAllArchivedAnalytics,
  getFoodWastage,
  recordFoodWastage,
  deleteFoodWastage,
  INITIAL_VOUCHERS,
  INITIAL_VOUCHER_SETTINGS,
  getVouchers,
  saveVoucher,
  deleteVoucher,
  getVoucherSettings,
  saveVoucherSettings
} from './supabase';
import {
  INITIAL_PRODUCTS,
  INITIAL_OFFERS,
  INITIAL_ORDERS,
  INITIAL_ADDONS,
  INITIAL_INGREDIENTS
} from './mockData';
import { 
  calculateOrderDeductions, 
  applyIngredientStockChange, 
  applyProductStockChange, 
  checkSizeAvailability, 
  checkProductAvailability, 
  getAvailableQuantity 
} from './utils/productUtils';
import CustomerView from './components/customer/CustomerView';

// Code-split heavy routes to keep initial bundle ultra-lightweight
const StaffLogin = React.lazy(() => import('./components/StaffLogin'));
const ManagerDashboard = React.lazy(() => import('./components/manager/ManagerDashboard'));
const EmployeeDashboard = React.lazy(() => import('./components/employee/EmployeeDashboard'));
const StaffPOSView = React.lazy(() => import('./components/employee/StaffPOSView'));

const getCachedData = (key, fallback) => {
  try {
    const cached = localStorage.getItem(key);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    return fallback;
  } catch {
    return fallback;
  }
};

const clearStaffCachedData = () => {
  clearCachedStaffAuth();
  [
    'kukooo_session',
    'kukooo_orders',
    'kukooo_products',
    'kukooo_ingredients',
    'kukooo_vouchers',
    'kukooo_order_archives',
    'kukooo_food_wastage'
  ].forEach(key => localStorage.removeItem(key));
};

const getDateKey = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const getDateRangeKeys = ({ startDate, endDate }) => {
  const dates = [];
  const cursor = new Date(`${startDate}T00:00:00`);
  const lastDate = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(lastDate.getTime()) || cursor > lastDate) return dates;
  while (cursor <= lastDate) {
    dates.push(getDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
};

const toDateRanges = (dates) => {
  const ranges = [];
  for (const date of dates) {
    const lastRange = ranges[ranges.length - 1];
    if (lastRange) {
      const nextDay = new Date(`${lastRange.endDate}T00:00:00`);
      nextDay.setDate(nextDay.getDate() + 1);
      if (getDateKey(nextDay) === date) {
        lastRange.endDate = date;
        continue;
      }
    }
    ranges.push({ startDate: date, endDate: date });
  }
  return ranges;
};

export default function App() {
  // Stale-While-Revalidate: hydrate instantly from cache or initial defaults (0ms wait)
  const [categories, setCategories] = useState(() => getCachedData('kukooo_categories', INITIAL_CATEGORIES));
  const [products, setProducts] = useState(() => getCachedData('kukooo_products', INITIAL_PRODUCTS));
  const [offers, setOffers] = useState(() => getCachedData('kukooo_offers', INITIAL_OFFERS));
  const [orders, setOrders] = useState(() =>
    isSupabaseConfigured ? [] : getCachedData('kukooo_orders', INITIAL_ORDERS)
  );
  const ordersFetchVersion = useRef(0);
  const [ordersLoadStatus, setOrdersLoadStatus] = useState('loading');
  const [ordersLoadError, setOrdersLoadError] = useState('');
  const ordersRangeRef = useRef(null);
  const loadedOrderDatesRef = useRef(new Set());
  const refreshOrders = useCallback(async (range, { force = false } = {}) => {
    const requestedRange = range || ordersRangeRef.current;
    if (range) ordersRangeRef.current = range;
    const { todayDateStr } = getTodayDateRange();
    const queryRange = requestedRange || { startDate: todayDateStr, endDate: todayDateStr };
    const requestedDates = getDateRangeKeys(queryRange);
    if (requestedDates.length === 0) {
      setOrdersLoadError('Invalid order date range.');
      setOrdersLoadStatus('error');
      return;
    }
    if (requestedDates.length > 7) {
      setOrdersLoadError('Order history is limited to a maximum of seven days.');
      setOrdersLoadStatus('error');
      return;
    }
    const missingDates = force
      ? requestedDates
      : requestedDates.filter(date => !loadedOrderDatesRef.current.has(date));
    if (missingDates.length === 0) {
      setOrdersLoadError('');
      setOrdersLoadStatus('loaded');
      return;
    }

    const requestVersion = ++ordersFetchVersion.current;
    setOrdersLoadStatus('loading');
    setOrdersLoadError('');
    try {
      const fetchedOrders = await Promise.all(toDateRanges(missingDates).map(getOrders));
      if (fetchedOrders.some(result => !Array.isArray(result))) {
        throw new Error('Supabase did not return an order list. Check the staff session and database permissions.');
      }
      const updatedOrders = fetchedOrders.flat();
      if (requestVersion === ordersFetchVersion.current) {
        requestedDates.forEach(date => loadedOrderDatesRef.current.add(date));
        setOrders(previous => {
          const byId = new Map();
          previous
            .filter(order => !force || !requestedDates.includes(getDateKey(order.timestamp)))
            .forEach(order => byId.set(order.order_id, order));
          updatedOrders.forEach(order => byId.set(order.order_id, order));
          return [...byId.values()].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        });
        setOrdersLoadStatus('loaded');
      }
    } catch (error) {
      console.error('Could not load staff orders from the database:', error);
      if (requestVersion === ordersFetchVersion.current) {
        setOrdersLoadError(error.message || 'Could not load orders from the database.');
        setOrdersLoadStatus('error');
      }
    }
  }, []);
  const [addons, setAddons] = useState(() => getCachedData('kukooo_addons', INITIAL_ADDONS));
  const [homepageSections, setHomepageSections] = useState(() => getCachedData('kukooo_homepage_sections', INITIAL_HOMEPAGE_SECTIONS));
  const [branches, setBranches] = useState(() => getCachedData('kukooo_branches', INITIAL_BRANCHES));
  const [ingredients, setIngredients] = useState(() => getCachedData('kukooo_ingredients', INITIAL_INGREDIENTS));
  const [vouchers, setVouchers] = useState(() => getCachedData('kukooo_vouchers', INITIAL_VOUCHERS));
  const [voucherSettings, setVoucherSettings] = useState(() => {
    try {
      const cached = localStorage.getItem('kukooo_voucher_settings');
      if (cached) return JSON.parse(cached);
    } catch (e) {
      console.warn("Could not load voucher settings from cache:", e);
    }
    return INITIAL_VOUCHER_SETTINGS;
  });
  const [archivedAnalytics, setArchivedAnalytics] = useState(() => getCachedData('kukooo_order_archives', []));
  const [foodWastage, setFoodWastage] = useState(() => getCachedData('kukooo_food_wastage', []));
  const [showSplash, setShowSplash] = useState(true);

  // Smooth 1-second splash loading screen timer
  useEffect(() => {
    const splashTimer = setTimeout(() => {
      setShowSplash(false);
    }, 1000);
    return () => clearTimeout(splashTimer);
  }, []);

  // Routing and Staff Session (hydrated from persistent cache)
  const [currentView, setCurrentView] = useState(() => {
    return localStorage.getItem('kukooo_session') || getCachedStaffAuth()?.role || 'home';
  }); // 'home' | 'staff-login' | 'manager' | 'employee' | 'pos'
  
  const [staffSession, setStaffSession] = useState(() => {
    return localStorage.getItem('kukooo_session') || getCachedStaffAuth()?.role || null; // 'manager' | 'employee' | null
  });

  useEffect(() => {
    let active = true;

    const handleSessionInvalidated = () => {
      if (!active) return;
      clearStaffCachedData();
      setStaffSession(null);
      setCurrentView(prev => (['manager', 'employee', 'pos'].includes(prev) ? 'staff-login' : prev));
    };

    const unsubscribeAuth = subscribeToAuthSessionChanges(() => {
      handleSessionInvalidated();
    });

    const verifyStaffSession = async () => {
      if (!staffSession) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const role = await getAuthenticatedStaffRole();
        if (!active || role === staffSession) return;
        handleSessionInvalidated();
      } catch (error) {
        if (isTransientAuthError(error)) {
          console.warn('Transient error verifying staff session; keeping cached session:', error.message);
          return;
        }
        console.error('Could not verify saved staff session:', error);
        handleSessionInvalidated();
      }
    };

    verifyStaffSession();

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === 'hidden') return;
      verifyStaffSession();
    };
    window.addEventListener('online', handleVisibilityOrOnline);
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);

    return () => {
      active = false;
      unsubscribeAuth();
      window.removeEventListener('online', handleVisibilityOrOnline);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
    };
  }, [staffSession]);

  // Calculate active view before effects
  let activeView = currentView;
  if ((activeView === 'manager' && staffSession !== 'manager') ||
      (activeView === 'employee' && staffSession !== 'employee')) {
    activeView = 'staff-login';
  }

  // --- FAST HYDRATION & REALTIME LIFECYCLE ---
  useEffect(() => {
    let isMounted = true;

    const initializeAppBackend = async () => {
      // Run database seed check in background
      seedDatabaseIfEmpty();

      const results = await Promise.allSettled([
        getCategories(),
        getProducts(),
        getOffers(),
        getAddons(),
        getHomepageSections(),
        getBranches(),
        getIngredients(),
        getVouchers(),
        getVoucherSettings()
      ]);
      if (!isMounted) return;

      const names = ['categories', 'products', 'offers', 'addons', 'homepage sections', 'branches', 'ingredients', 'vouchers', 'voucher settings'];
      const values = results.map((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Error loading ${names[index]} from backend:`, result.reason);
          return null;
        }
        return result.value;
      });
      const [cats, prods, offs, adds, secs, brs, ings, vchs, vchSettings] = values;

      if (cats && cats.length) setCategories(cats);
      if (prods && prods.length) setProducts(prods);
      if (offs && offs.length) setOffers(offs);
      if (adds && adds.length) setAddons(adds);
      if (secs && secs.length) setHomepageSections(secs);
      if (brs && brs.length) setBranches(brs);
      if (ings && ings.length) setIngredients(ings);
      if (vchs && vchs.length) setVouchers(vchs);
      if (vchSettings) setVoucherSettings(vchSettings);
    };

    initializeAppBackend();

    let unsubscribeOrders = () => {};
    if (staffSession) {
      unsubscribeOrders = subscribeToOrders((updatedOrders) => {
        if (isMounted && Array.isArray(updatedOrders)) {
          loadedOrderDatesRef.current.add(getTodayDateRange().todayDateStr);
          if (!ordersRangeRef.current) ordersFetchVersion.current += 1;
          setOrders(previous => {
            const byId = new Map(previous.map(order => [order.order_id, order]));
            updatedOrders.forEach(order => byId.set(order.order_id, order));
            return [...byId.values()].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
          });
          setOrdersLoadError('');
          setOrdersLoadStatus('loaded');
        }
      }, (error) => {
        if (!isMounted) return;
        console.error('Live order refresh failed:', error);
        setOrdersLoadError(error.message || 'Live order refresh failed.');
        setOrdersLoadStatus('error');
      });
    }

    const unsubscribeProducts = subscribeToProducts((updatedProducts) => {
      if (isMounted && updatedProducts) setProducts(updatedProducts);
    });

    const unsubscribeIngredients = subscribeToIngredients((updatedIngredients) => {
      if (isMounted && updatedIngredients) setIngredients(updatedIngredients);
    });

    return () => {
      isMounted = false;
      unsubscribeOrders();
      unsubscribeProducts();
      unsubscribeIngredients();
    };
  }, [staffSession]);

  // Lazy load analytics archives & food wastage only when manager view is accessed
  useEffect(() => {
    if (activeView === 'manager') {
      if (archivedAnalytics.length === 0) {
        getArchivedAnalytics().then(archs => {
          if (archs && archs.length) setArchivedAnalytics(archs);
        }).catch(console.warn);
      }
      getFoodWastage().then(fw => {
        if (fw && fw.length) setFoodWastage(fw);
      }).catch(console.warn);
    }
  }, [activeView, archivedAnalytics.length]);

  // Sync session state to LocalStorage
  useEffect(() => {
    if (staffSession) {
      localStorage.setItem('kukooo_session', staffSession);
    } else {
      localStorage.removeItem('kukooo_session');
    }
  }, [staffSession]);

  // --- DATA REFRESH HELPER (Targeted / Non-blocking) ---
  const refreshData = async () => {
    const ordersRequestVersion = ++ordersFetchVersion.current;
    const results = await Promise.allSettled([
      getCategories(),
      getProducts(),
      getOffers(),
      getOrders(),
      getAddons(),
      getHomepageSections(),
      getBranches(),
      getIngredients(),
      getVouchers(),
      getVoucherSettings()
    ]);
    const names = ['categories', 'products', 'offers', 'orders', 'addons', 'homepage sections', 'branches', 'ingredients', 'vouchers', 'voucher settings'];
    const values = results.map((result, index) => {
      if (result.status === 'rejected') {
        console.error(`Failed to refresh ${names[index]}:`, result.reason);
        return null;
      }
      return result.value;
    });
    const [cats, prods, offs, ords, adds, secs, brs, ings, vchs, vchSettings] = values;
    if (cats) setCategories(cats);
    if (prods) setProducts(prods);
    if (offs) setOffers(offs);
    if (ordersRequestVersion === ordersFetchVersion.current) {
      if (Array.isArray(ords)) {
        setOrders(ords);
        setOrdersLoadError('');
        setOrdersLoadStatus('loaded');
      } else {
        const orderError = results[3].status === 'rejected'
          ? results[3].reason
          : new Error('Supabase did not return an order list.');
        setOrdersLoadError(orderError.message || 'Could not load orders from the database.');
        setOrdersLoadStatus('error');
      }
    }
    if (adds) setAddons(adds);
    if (secs) setHomepageSections(secs);
    if (brs) setBranches(brs);
    if (ings) setIngredients(ings);
    if (vchs) setVouchers(vchs);
    if (vchSettings) setVoucherSettings(vchSettings);
  };

  // --- OPTIMISTIC OPERATIONS API ---
  const handleArchiveOrderAnalytics = async (params) => {
    try {
      const result = await archiveOrderAnalytics(params);
      // Refresh archives and orders optimistically
      const ordersRequestVersion = ++ordersFetchVersion.current;
      const [newOrds, newArchs] = await Promise.all([getOrders(), getArchivedAnalytics()]);
      if (ordersRequestVersion === ordersFetchVersion.current && Array.isArray(newOrds)) {
        setOrders(newOrds);
        setOrdersLoadError('');
        setOrdersLoadStatus('loaded');
      }
      setArchivedAnalytics(newArchs);
      return result;
    } catch (err) {
      console.error("Failed to archive order analytics:", err);
      throw err;
    }
  };

  const handleRecordFoodWastage = async (entry) => {
    try {
      const created = await recordFoodWastage(entry);
      setFoodWastage(prev => [created, ...prev]);
      const [updatedIngredients, updatedProducts] = await Promise.all([
        getIngredients(),
        getProducts()
      ]);
      setIngredients(updatedIngredients);
      setProducts(updatedProducts);
      return created;
    } catch (err) {
      console.error("Failed to record food wastage:", err);
      throw err;
    }
  };

  const handleDeleteFoodWastage = async (wasteId) => {
    try {
      await deleteFoodWastage(wasteId);
      const [updatedIngredients, updatedProducts] = await Promise.all([
        getIngredients(),
        getProducts(),
        getFoodWastage()
      ]);
      setIngredients(updatedIngredients);
      setProducts(updatedProducts);
      setFoodWastage(prev => (prev || []).filter(w => w.id !== wasteId));
      const freshWastage = await getFoodWastage();
      setFoodWastage(freshWastage);
    } catch (err) {
      console.error("Failed to delete food wastage:", err);
      throw err;
    }
  };

  const handleDeleteArchivedAnalytics = async (archiveId) => {
    try {
      await deleteArchivedAnalytics(archiveId);
      setArchivedAnalytics(prev => prev.filter(a => a.id !== archiveId));
    } catch (err) {
      console.error("Failed to delete archived analytics:", err);
      throw err;
    }
  };

  const handleClearAllArchivedAnalytics = async () => {
    try {
      await clearAllArchivedAnalytics();
      setArchivedAnalytics([]);
    } catch (err) {
      console.error("Failed to clear all archived analytics:", err);
      throw err;
    }
  };

  const placeOrder = async (newOrder) => {
    // 1. Validate inventory and availability for every item and size
    for (const item of (newOrder.items || [])) {
      const pId = (item.product_id || item.id || '').toString();
      const prod = products.find(p => p.id.toString() === pId);
      if (!prod || !prod.is_available) {
        throw new Error(`"${item.name}" is currently unavailable.`);
      }

      const itemQty = parseInt(item.quantity || 1, 10);
      if (item.size && prod.has_sizes && prod.sizes) {
        const matchingSize = prod.sizes.find(s => s.name === item.size.name);
        if (!matchingSize || !checkSizeAvailability(prod, matchingSize, ingredients)) {
          throw new Error(`"${prod.name} (${item.size.name})" is currently unavailable and cannot be ordered.`);
        }
        const availQty = getAvailableQuantity(prod, matchingSize, ingredients, products);
        if (itemQty > availQty) {
          throw new Error(`Only ${availQty} available for "${prod.name} (${item.size.name})". Cannot place order for ${itemQty}.`);
        }
      } else {
        if (!checkProductAvailability(prod, products, ingredients)) {
          throw new Error(`"${prod.name}" is currently unavailable and cannot be ordered.`);
        }
        const availQty = getAvailableQuantity(prod, null, ingredients, products);
        if (itemQty > availQty) {
          throw new Error(`Only ${availQty} available for "${prod.name}". Cannot place order for ${itemQty}.`);
        }
      }
    }

    // 2. Compute stock deductions
    const { ingredientDeductions, productDeductions } = calculateOrderDeductions(newOrder.items || [], products);

    // 3. Optimistic UI: Prepend order to state
    ordersFetchVersion.current += 1;
    setOrders(prev => [newOrder, ...prev]);

    // Increment voucher usage optimistically
    if (newOrder.voucher_code) {
      setVouchers(prev => prev.map(v =>
        v.code?.toUpperCase() === newOrder.voucher_code?.toUpperCase()
          ? { ...v, times_used: (Number(v.times_used) || 0) + 1 }
          : v
      ));
    }

    // 4. Optimistic UI: Deduct ingredients stock immediately
    setIngredients(prev => applyIngredientStockChange(prev, ingredientDeductions, false));

    // 5. Optimistic UI: Deduct legacy product stock immediately
    setProducts(prev => applyProductStockChange(prev, productDeductions, false));

    // 6. Persist to DB asynchronously
    try {
      await placeOrderInDB(newOrder, products);
    } catch (err) {
      console.error("Failed to place order:", err);
      ordersFetchVersion.current += 1;
      setOrders(prev => prev.filter(order => order.order_id !== newOrder.order_id));
      setIngredients(prev => applyIngredientStockChange(prev, ingredientDeductions, true));
      setProducts(prev => applyProductStockChange(prev, productDeductions, true));
      if (newOrder.voucher_code) {
        setVouchers(prev => prev.map(v =>
          v.code?.toUpperCase() === newOrder.voucher_code?.toUpperCase()
            ? { ...v, times_used: Math.max(0, (Number(v.times_used) || 0) - 1) }
            : v
        ));
      }
      alert(`Order was not saved to the database and has been removed from the live order list. ${err.message || 'Please try again.'}`);
      throw err;
    }
  };

  const updateOrderStatus = async (orderId, newStatus) => {
    const currentOrder = orders.find(o => o.order_id === orderId);
    const prevStatus = (currentOrder?.status || '').toLowerCase();
    const nextStatus = (newStatus || '').toLowerCase();
    const isBecomingCancelled = prevStatus !== 'cancelled' && nextStatus === 'cancelled';
    const isUncancelling = prevStatus === 'cancelled' && nextStatus !== 'cancelled';

    // 1. Optimistic status update
    ordersFetchVersion.current += 1;
    setOrders(prev => prev.map(o => o.order_id === orderId ? { ...o, status: newStatus } : o));

    // 2. Optimistic inventory update when order status changes to/from cancelled
    if (currentOrder && (isBecomingCancelled || isUncancelling)) {
      const { ingredientDeductions, productDeductions } = calculateOrderDeductions(currentOrder.items || [], products);

      if (isBecomingCancelled) {
        // Return all inventory items of the cancelled order
        setIngredients(prev => applyIngredientStockChange(prev, ingredientDeductions, true));
        setProducts(prev => applyProductStockChange(prev, productDeductions, true));
      } else if (isUncancelling) {
        // Re-deduct inventory items if order is restored from cancelled
        setIngredients(prev => applyIngredientStockChange(prev, ingredientDeductions, false));
        setProducts(prev => applyProductStockChange(prev, productDeductions, false));
      }
    }

    try {
      await updateOrderStatusInDB(orderId, newStatus, products, currentOrder);
    } catch (err) {
      console.error("Failed to update status:", err);
      await refreshOrders();
      alert(`Order status was not saved to the database. ${err.message || ''}`);
    }
  };

  const updateOrderDetails = async (orderId, items, totalAmount, extraFields = {}) => {
    ordersFetchVersion.current += 1;
    setOrders(prev => prev.map(o => o.order_id === orderId ? { ...o, items, total_amount: totalAmount, ...extraFields } : o));
    try {
      await updateOrderDetailsInDB(orderId, items, totalAmount, extraFields);
    } catch (err) {
      console.error("Failed to update order details:", err);
      await refreshOrders();
      alert(`Order changes were not saved to the database. ${err.message || ''}`);
    }
  };

  const handleDeleteOrder = async (orderId) => {
    ordersFetchVersion.current += 1;
    setOrders(prev => prev.filter(o => o.order_id !== orderId));
    try {
      await deleteOrderInDB(orderId);
    } catch (err) {
      console.error("Failed to delete order:", err);
      await refreshOrders();
      alert(`Order was not deleted from the database. ${err.message || ''}`);
    }
  };

  const handleSaveProduct = async (prod) => {
    setProducts(prev => {
      const idx = prev.findIndex(p => p.id.toString() === prod.id.toString());
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = prod;
        return next;
      }
      return [...prev, prod];
    });
    try {
      await saveProduct(prod);
    } catch (err) {
      console.error("Failed to save product:", err);
    }
  };

  const handleDeleteProduct = async (id) => {
    setProducts(prev => prev.filter(p => p.id.toString() !== id.toString()));
    try {
      await deleteProduct(id);
    } catch (err) {
      console.error("Failed to delete product:", err);
    }
  };

  const handleSaveCategory = async (id, name, image_url) => {
    const categoryIndex = categories.findIndex(category => category.id === id);
    const display_order = categoryIndex >= 0
      ? (categories[categoryIndex].display_order ?? categoryIndex)
      : categories.length;
    setCategories(prev => {
      const idx = prev.findIndex(c => c.id === id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], name, display_order, ...(image_url ? { image_url } : {}) };
        return next;
      }
      return [...prev, { id, name, image_url, display_order }];
    });
    try {
      await saveCategory(id, name, image_url, display_order);
    } catch (err) {
      console.error("Failed to save category:", err);
    }
  };

  const handleReorderCategories = async (orderedCategories) => {
    const previousCategories = categories;
    const nextCategories = orderedCategories.map((category, display_order) => ({
      ...category,
      display_order
    }));
    setCategories(nextCategories);

    try {
      await saveCategoryOrder(nextCategories);
    } catch (err) {
      console.error("Failed to reorder categories:", err);
      setCategories(previousCategories);
      throw err;
    }
  };

  const handleDeleteCategory = async (id) => {
    setCategories(prev => prev.filter(c => c.id !== id));
    try {
      await deleteCategory(id);
    } catch (err) {
      console.error("Failed to delete category:", err);
    }
  };

  const handleSaveOffer = async (off) => {
    setOffers(prev => {
      const idx = prev.findIndex(o => o.id.toString() === off.id.toString());
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = off;
        return next;
      }
      return [...prev, off];
    });
    try {
      await saveOffer(off);
    } catch (err) {
      console.error("Failed to save offer:", err);
    }
  };

  const handleDeleteOffer = async (id) => {
    setOffers(prev => prev.filter(o => o.id.toString() !== id.toString()));
    try {
      await deleteOffer(id);
    } catch (err) {
      console.error("Failed to delete offer:", err);
    }
  };

  const handleUpdateProductStock = async (id, newQuantity) => {
    const qty = parseInt(newQuantity, 10);
    setProducts(prev => prev.map(p => p.id.toString() === id.toString() ? { ...p, quantity: qty } : p));
    try {
      await updateProductStock(id, qty);
    } catch (err) {
      console.error("Failed to update product stock:", err);
    }
  };

  const handleSaveIngredient = async (ingredient) => {
    setIngredients(prev => {
      const idx = prev.findIndex(i => i.id === ingredient.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = ingredient;
        return next;
      }
      return [...prev, ingredient];
    });
    try {
      await saveIngredient(ingredient);
    } catch (err) {
      console.error("Failed to save ingredient:", err);
    }
  };

  const handleDeleteIngredient = async (id) => {
    setIngredients(prev => prev.filter(i => i.id !== id));
    try {
      await deleteIngredient(id);
    } catch (err) {
      console.error("Failed to delete ingredient:", err);
    }
  };

  const handleUpdateIngredientStock = async (id, newQuantity) => {
    const qty = parseInt(newQuantity, 10);
    setIngredients(prev => prev.map(i => i.id.toString() === id.toString() ? { ...i, quantity: qty } : i));
    try {
      await updateIngredientStock(id, qty);
    } catch (err) {
      console.error("Failed to update ingredient stock:", err);
    }
  };

  const handleSaveAddon = async (addon) => {
    const id = addon.id || `add-${Date.now()}`;
    const newAddon = { ...addon, id };
    setAddons(prev => {
      const idx = prev.findIndex(a => a.id === id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = newAddon;
        return next;
      }
      return [...prev, newAddon];
    });
    try {
      await saveAddon(newAddon);
    } catch (err) {
      console.error("Failed to save addon:", err);
    }
  };

  const handleDeleteAddon = async (id) => {
    setAddons(prev => prev.filter(a => a.id !== id));
    try {
      await deleteAddon(id);
    } catch (err) {
      console.error("Failed to delete addon:", err);
    }
  };

  const handleSaveHomepageSection = async (sec) => {
    setHomepageSections(prev => {
      const idx = prev.findIndex(s => s.id === sec.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = sec;
        return next;
      }
      return [...prev, sec];
    });
    try {
      await saveHomepageSection(sec);
    } catch (err) {
      console.error("Failed to save homepage section:", err);
    }
  };

  const handleDeleteHomepageSection = async (id) => {
    setHomepageSections(prev => prev.filter(s => s.id !== id));
    try {
      await deleteHomepageSection(id);
    } catch (err) {
      console.error("Failed to delete homepage section:", err);
    }
  };

  const handleSaveBranch = async (branch) => {
    setBranches(prev => {
      const idx = prev.findIndex(b => b.id === branch.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = branch;
        return next;
      }
      return [...prev, branch];
    });
    try {
      await saveBranch(branch);
    } catch (err) {
      console.error("Failed to save branch:", err);
    }
  };

  const handleDeleteBranch = async (id) => {
    setBranches(prev => prev.filter(b => b.id !== id));
    try {
      await deleteBranch(id);
    } catch (err) {
      console.error("Failed to delete branch:", err);
    }
  };

  const handleSaveVoucher = async (voucher) => {
    setVouchers(prev => {
      const idx = prev.findIndex(v => v.id === voucher.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = voucher;
        return next;
      }
      return [...prev, voucher];
    });
    try {
      await saveVoucher(voucher);
    } catch (err) {
      console.error("Failed to save voucher:", err);
    }
  };

  const handleDeleteVoucher = async (id) => {
    setVouchers(prev => prev.filter(v => v.id !== id));
    try {
      await deleteVoucher(id);
    } catch (err) {
      console.error("Failed to delete voucher:", err);
    }
  };

  const handleSaveVoucherSettings = async (settings) => {
    setVoucherSettings(settings);
    try {
      await saveVoucherSettings(settings);
    } catch (err) {
      console.error("Failed to save voucher settings:", err);
    }
  };

  const handleLogin = (role) => {
    setOrdersLoadStatus('loading');
    setOrdersLoadError('');
    setStaffSession(role);
    setCurrentView(role);
  };

  const handleLogout = async () => {
    try {
      await signOutStaff();
      clearStaffCachedData();
      setStaffSession(null);
      setCurrentView('staff-login');
    } catch (error) {
      console.error("Failed to sign out:", error);
      alert("Could not securely sign out. Please try again.");
    }
  };

  if (showSplash) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col justify-center items-center font-sans gap-4 transition-all duration-300">
        <div className="w-16 h-16 border-8 border-secondary border-t-primary rounded-full animate-spin"></div>
        <h2 className="text-xl font-black text-accent tracking-tight">Licking the spoons...</h2>
        <p className="text-sm font-bold text-gray-400">Setting up Mr. Kukooo Kitchen</p>
      </div>
    );
  }

  const renderWarningBanner = () => {
    if (isSupabaseConfigured) return null;
    return (
      <div className="bg-amber-500 text-accent font-black py-2 px-4 text-center text-xs border-b-4 border-accent relative z-50">
        ⚠️ Running in LocalStorage Fallback Mode. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment to connect to your live database.
      </div>
    );
  };

  const renderView = () => {
    switch (activeView) {
      case 'staff-login':
        return (
          <Suspense fallback={<ViewLoader />}>
            <StaffLogin 
              onLogin={handleLogin}
              navigateToHome={() => setCurrentView('home')}
            />
          </Suspense>
        );
      case 'manager':
        return (
          <Suspense fallback={<ViewLoader />}>
            <ManagerDashboard 
              categories={categories}
              products={products}
              offers={offers}
              orders={orders}
              ordersLoadStatus={ordersLoadStatus}
              ordersLoadError={ordersLoadError}
              refreshOrders={refreshOrders}
              archivedAnalytics={archivedAnalytics}
              archiveOrderAnalytics={handleArchiveOrderAnalytics}
              addons={addons}
              saveAddon={handleSaveAddon}
              deleteAddon={handleDeleteAddon}
              homepageSections={homepageSections}
              saveHomepageSection={handleSaveHomepageSection}
              deleteHomepageSection={handleDeleteHomepageSection}
              branches={branches}
              saveBranch={handleSaveBranch}
              deleteBranch={handleDeleteBranch}
              saveCategory={handleSaveCategory}
              reorderCategories={handleReorderCategories}
              deleteCategory={handleDeleteCategory}
              saveProduct={handleSaveProduct}
              deleteProduct={handleDeleteProduct}
              saveOffer={handleSaveOffer}
              deleteOffer={handleDeleteOffer}
              updateOrderStatus={updateOrderStatus}
              deleteOrder={handleDeleteOrder}
              refreshData={refreshData}
              onLogout={handleLogout}
              ingredients={ingredients}
              saveIngredient={handleSaveIngredient}
              deleteIngredient={handleDeleteIngredient}
              updateIngredientStock={handleUpdateIngredientStock}
              updateProductStock={handleUpdateProductStock}
              vouchers={vouchers}
              saveVoucher={handleSaveVoucher}
              deleteVoucher={handleDeleteVoucher}
              voucherSettings={voucherSettings}
              saveVoucherSettings={handleSaveVoucherSettings}
              navigateToPOS={() => setCurrentView('pos')}
              foodWastage={foodWastage}
              recordFoodWastage={handleRecordFoodWastage}
              deleteFoodWastage={handleDeleteFoodWastage}
              deleteArchivedAnalytics={handleDeleteArchivedAnalytics}
              clearAllArchivedAnalytics={handleClearAllArchivedAnalytics}
            />
          </Suspense>
        );
      case 'employee':
        return (
          <Suspense fallback={<ViewLoader />}>
            <EmployeeDashboard 
              orders={orders}
              ordersLoadStatus={ordersLoadStatus}
              ordersLoadError={ordersLoadError}
              refreshOrders={refreshOrders}
              products={products}
              categories={categories}
              branches={branches}
              updateOrderStatus={updateOrderStatus}
              updateOrderDetails={updateOrderDetails}
              deleteOrder={handleDeleteOrder}
              onLogout={handleLogout}
              ingredients={ingredients}
              saveIngredient={handleSaveIngredient}
              deleteIngredient={handleDeleteIngredient}
              updateIngredientStock={handleUpdateIngredientStock}
              updateProductStock={handleUpdateProductStock}
              saveProduct={handleSaveProduct}
              navigateToPOS={() => setCurrentView('pos')}
              foodWastage={foodWastage}
              recordFoodWastage={handleRecordFoodWastage}
              deleteFoodWastage={handleDeleteFoodWastage}
            />
          </Suspense>
        );
      case 'pos':
        return (
          <Suspense fallback={<ViewLoader />}>
            <StaffPOSView 
              orders={orders}
              categories={categories}
              products={products}
              addons={addons}
              ingredients={ingredients}
              branches={branches}
              placeOrder={placeOrder}
              navigateToStaffLogin={() => setCurrentView(staffSession || 'staff-login')}
            />
          </Suspense>
        );
      case 'home':
      default:
        return (
          <CustomerView 
            categories={categories}
            products={products}
            offers={offers}
            orders={orders}
            addons={addons}
            homepageSections={homepageSections}
            branches={branches}
            ingredients={ingredients}
            vouchers={vouchers}
            voucherSettings={voucherSettings}
            placeOrder={placeOrder}
            navigateToStaffLogin={() => setCurrentView(staffSession || 'staff-login')}
          />
        );
    }
  };

  return (
    <AppErrorBoundary>
      {renderWarningBanner()}
      {renderView()}
    </AppErrorBoundary>
  );
}

function ViewLoader() {
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col justify-center items-center font-sans gap-3">
      <div className="w-10 h-10 border-4 border-secondary border-t-primary rounded-full animate-spin"></div>
      <p className="text-xs font-black text-gray-400 uppercase tracking-wider">Loading view...</p>
    </div>
  );
}

/**
 * Error Boundary: catches render-time errors that would otherwise cause a blank screen.
 * Shows a friendly error card and allows the user to reload.
 */
class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('[AppErrorBoundary] Uncaught render error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-gray-50 flex flex-col justify-center items-center font-sans gap-4 p-6">
          <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center text-3xl">⚠️</div>
          <h2 className="text-xl font-black text-accent tracking-tight">Something went wrong</h2>
          <p className="text-sm text-gray-500 text-center max-w-sm">
            A display error occurred. This is usually temporary. Please reload the page or sign out and sign back in.
          </p>
          <p className="text-xs font-mono text-red-500 bg-red-50 border border-red-200 rounded p-3 max-w-md break-all text-center">
            {this.state.error?.message || 'Unknown error'}
          </p>
          <div className="flex gap-3">
            <button
              onClick={() => window.location.reload()}
              className="bg-primary text-white font-medium px-4 py-2 rounded-md text-sm cursor-pointer hover:bg-primary-hover transition-colors"
            >
              Reload Page
            </button>
            <button
              onClick={() => {
                localStorage.removeItem('kukooo_session');
                localStorage.removeItem('kukooo_staff_role_cache');
                window.location.reload();
              }}
              className="bg-gray-100 text-gray-700 font-medium px-4 py-2 rounded-md text-sm cursor-pointer hover:bg-gray-200 transition-colors"
            >
              Sign Out &amp; Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
