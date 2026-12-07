import { createClient } from '@supabase/supabase-js';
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
  applyProductStockChange 
} from './utils/productUtils';

// Default categories
export const INITIAL_CATEGORIES = [
  { id: 'cat-pizzas', name: 'Pizzas', image_url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=200&auto=format&fit=crop&q=80' },
  { id: 'cat-burgers', name: 'Burgers', image_url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=200&auto=format&fit=crop&q=80' },
  { id: 'cat-sides', name: 'Sides', image_url: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=200&auto=format&fit=crop&q=80' },
  { id: 'cat-drinks', name: 'Drinks', image_url: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=200&auto=format&fit=crop&q=80' },
  { id: 'cat-azadi-deals', name: 'Azadi Deals', image_url: 'https://images.unsplash.com/photo-1550547660-d9450f859349?w=200&auto=format&fit=crop&q=80' }
];

// Default sections
export const INITIAL_HOMEPAGE_SECTIONS = [
  { id: 'sec-explore', name: 'Explore Menu', type: 'categories', is_active: true, branch_ids: ['branch-chak-104sb'] },
  { id: 'sec-featured', name: 'Featured Products', type: 'products', is_active: true, branch_ids: ['branch-chak-104sb'] },
  { id: 'sec-recommendations', name: 'Chef Recommendations', type: 'products', is_active: true, branch_ids: ['branch-chak-104sb'] },
  { id: 'sec-special-deals', name: 'Special Deals', type: 'products', is_active: true, branch_ids: ['branch-chak-104sb'] }
];

export const INITIAL_BRANCHES = [
  {
    id: 'branch-chak-104sb',
    name: 'Sargodha Main Branch',
    address: 'chak 104 SB luqman Chowk, Sargodha 40100',
    lat: 32.000028,
    lng: 72.694944,
    maps_link: 'https://maps.google.com/?q=32.000028,72.694944'
  }
];

const getDefaultBranchDeliveryZones = () => [
  { maxRadius: 5, charge: 0 },
  { maxRadius: 15, charge: 150 }
];

const normalizeBranch = ({ delivery_zones: deliveryZones, ...branch }) => ({
  ...branch,
  deliveryZones: branch.deliveryZones || deliveryZones || getDefaultBranchDeliveryZones()
});

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const cloudinaryCloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
const cloudinaryUploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

export const isSupabaseConfigured = !!supabaseUrl && !!supabaseAnonKey;
export const isCloudinaryConfigured = !!cloudinaryCloudName && !!cloudinaryUploadPreset;
export const isFirebaseConfigured = isSupabaseConfigured; // Backward compatibility alias

export const getTodayDateRange = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const todayDateStr = `${year}-${month}-${day}`;
  return {
    todayDateStr,
    startOfToday: new Date(year, now.getMonth(), now.getDate()).toISOString(),
    endOfToday: new Date(year, now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString()
  };
};

export let supabase = null;

if (isSupabaseConfigured) {
  try {
    supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
    console.log("Supabase initialized successfully.");
  } catch (error) {
    console.error("Supabase initialization failed:", error);
  }
} else {
  console.warn("VITE_SUPABASE_URL not set. Running in LocalStorage fallback mode.");
}

const withTimeout = (promise, ms = 4000) => {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms))
  ]);
};

const runDbOperation = async (supabaseOp, localOp) => {
  if (isSupabaseConfigured && supabase) {
    try {
      return await withTimeout(supabaseOp(), 4000);
    } catch (err) {
      console.warn("Supabase operation failed/timed out, falling back to LocalStorage:", err.message);
    }
  }
  return await localOp();
};

const STAFF_AUTH_CACHE_KEY = 'kukooo_staff_role_cache';
const STAFF_ROLE_REVALIDATE_MS = 5 * 60 * 1000;
let memoryStaffAuthCache = null;
let inFlightSessionPromise = null;
let inFlightRolePromise = null;

const isValidStaffRole = (role) => ['manager', 'employee'].includes(role);

export const getCachedStaffAuth = () => {
  if (memoryStaffAuthCache && isValidStaffRole(memoryStaffAuthCache.role)) {
    return memoryStaffAuthCache;
  }
  try {
    const raw = localStorage.getItem(STAFF_AUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.uid && isValidStaffRole(parsed.role)) {
      memoryStaffAuthCache = parsed;
      return parsed;
    }
  } catch {
    // Ignore malformed cache
  }
  return null;
};

const setCachedStaffAuth = ({ uid, email = '', role }) => {
  if (!uid || !isValidStaffRole(role)) return;
  const entry = { uid, email, role, updatedAt: Date.now() };
  memoryStaffAuthCache = entry;
  try {
    localStorage.setItem(STAFF_AUTH_CACHE_KEY, JSON.stringify(entry));
    localStorage.setItem('kukooo_session', role);
  } catch (err) {
    console.warn('Could not persist staff auth cache:', err);
  }
};

export const clearCachedStaffAuth = () => {
  memoryStaffAuthCache = null;
  try {
    localStorage.removeItem(STAFF_AUTH_CACHE_KEY);
  } catch {
    // Ignore storage error
  }
};

export const isTransientAuthError = (error) => {
  if (!error) return false;
  const msg = `${error.message || ''} ${error.code || ''} ${error.name || ''}`.toLowerCase();
  if (
    msg.includes('invalid_grant') ||
    msg.includes('refresh_token_not_found') ||
    msg.includes('invalid refresh token') ||
    msg.includes('user not found') ||
    (msg.includes('jwt expired') && error.status === 401)
  ) {
    return false;
  }
  return (
    error.name === 'AuthRetryableFetchError' ||
    error.status === 0 ||
    msg.includes('timeout') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('load failed') ||
    msg.includes('fetch') ||
    msg.includes('lock') ||
    msg.includes('abort') ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  );
};

const getSafeSupabaseSession = async () => {
  if (!isSupabaseConfigured || !supabase) return null;
  if (inFlightSessionPromise) return inFlightSessionPromise;

  inFlightSessionPromise = (async () => {
    const { data, error } = await withTimeout(supabase.auth.getSession(), 5000);
    if (error) throw error;

    const session = data?.session || null;
    if (!session) return null;

    // Proactively refresh access token if expired or expiring within 60 seconds
    const expiresAtMs = (session.expires_at || 0) * 1000;
    if (expiresAtMs > 0 && expiresAtMs <= Date.now() + 60_000) {
      try {
        const { data: refreshed, error: refreshError } = await withTimeout(
          supabase.auth.refreshSession(),
          6000
        );
        if (refreshError) {
          if (isTransientAuthError(refreshError)) {
            return session;
          }
          throw refreshError;
        }
        return refreshed?.session || session;
      } catch (refreshErr) {
        if (isTransientAuthError(refreshErr)) {
          return session;
        }
        throw refreshErr;
      }
    }

    return session;
  })().finally(() => {
    inFlightSessionPromise = null;
  });

  return inFlightSessionPromise;
};

const hasSupabaseSession = async () => {
  if (!isSupabaseConfigured || !supabase) return false;
  try {
    const session = await getSafeSupabaseSession();
    return !!session;
  } catch (error) {
    if (isTransientAuthError(error)) {
      return !!getCachedStaffAuth();
    }
    throw error;
  }
};

const fetchAndCacheUserRole = async (user) => {
  const { data, error } = await withTimeout(
    supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .maybeSingle(),
    5000
  );
  if (error) throw error;
  if (isValidStaffRole(data?.role)) {
    setCachedStaffAuth({ uid: user.id, email: user.email || '', role: data.role });
    return data.role;
  }
  clearCachedStaffAuth();
  return null;
};

export const getAuthenticatedStaffRole = async ({ forceRefresh = false } = {}) => {
  if (!isSupabaseConfigured || !supabase) return null;
  if (!forceRefresh && inFlightRolePromise) return inFlightRolePromise;

  const lookupPromise = (async () => {
    const cached = getCachedStaffAuth();
    let session;

    try {
      session = await getSafeSupabaseSession();
    } catch (sessionError) {
      if (isTransientAuthError(sessionError) && cached) {
        return cached.role;
      }
      throw sessionError;
    }

    if (!session) {
      // If offline while Supabase auto-refresh hasn't hydrated, keep cached role until back online
      if (typeof navigator !== 'undefined' && navigator.onLine === false && cached) {
        return cached.role;
      }
      clearCachedStaffAuth();
      return null;
    }

    if (!forceRefresh && cached && cached.uid === session.user.id) {
      // Revalidate stale cache silently in background without blocking or invalidating on transient errors
      if (Date.now() - (cached.updatedAt || 0) > STAFF_ROLE_REVALIDATE_MS) {
        fetchAndCacheUserRole(session.user).catch((err) => {
          if (!isTransientAuthError(err)) {
            console.warn('Background staff role revalidation failed:', err);
          }
        });
      }
      return cached.role;
    }

    try {
      return await fetchAndCacheUserRole(session.user);
    } catch (roleError) {
      if (isTransientAuthError(roleError) && cached && cached.uid === session.user.id) {
        return cached.role;
      }
      throw roleError;
    }
  })();

  if (!forceRefresh) {
    inFlightRolePromise = lookupPromise.finally(() => {
      inFlightRolePromise = null;
    });
    return inFlightRolePromise;
  }

  return lookupPromise;
};

export const subscribeToAuthSessionChanges = (onSignedOut) => {
  if (!isSupabaseConfigured || !supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      clearCachedStaffAuth();
      onSignedOut?.();
    } else if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.user) {
      const cached = getCachedStaffAuth();
      if (cached && cached.uid === session.user.id) {
        setCachedStaffAuth({
          uid: session.user.id,
          email: session.user.email || cached.email || '',
          role: cached.role
        });
      }
    }
  });
  return () => {
    data?.subscription?.unsubscribe();
  };
};

// ==========================================
// 1. FILE UPLOAD CONTROLLER (CLOUDINARY CDN)
// ==========================================
export const uploadImage = async (file, folder = 'mrkukooo') => {
  if (!file) return '';

  // If already a valid URL string, return directly
  if (typeof file === 'string') {
    if (file.startsWith('http://') || file.startsWith('https://')) return file;
  }

  const compressImage = (fileObj) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let { width, height } = img;
          const MAX_SIZE = 1200;
          if (width > height) {
            if (width > MAX_SIZE) { height *= MAX_SIZE / width; width = MAX_SIZE; }
          } else {
            if (height > MAX_SIZE) { width *= MAX_SIZE / height; height = MAX_SIZE; }
          }
          canvas.width = Math.round(width);
          canvas.height = Math.round(height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        };
        img.onerror = () => reject(new Error("Image processing failed"));
        img.src = event.target.result;
      };
      reader.onerror = () => reject(new Error("File read failed"));
      reader.readAsDataURL(fileObj);
    });
  };

  const dataURLtoFile = (dataurl, filename) => {
    const arr = dataurl.split(',');
    const mime = arr[0].match(/:(.*?);/)[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) { u8arr[n] = bstr.charCodeAt(n); }
    return new File([u8arr], filename, { type: mime });
  };

  try {
    const base64Str = await compressImage(file);
    const fileName = `${Date.now()}_${(file.name || 'image').replace(/\s+/g, '_').split('.')[0]}.jpg`;
    const compressedFile = dataURLtoFile(base64Str, fileName);

    // Primary: Cloudinary CDN Direct Upload (Zero Supabase Egress)
    if (isCloudinaryConfigured) {
      const formData = new FormData();
      formData.append('file', compressedFile);
      formData.append('upload_preset', cloudinaryUploadPreset);
      if (folder) formData.append('folder', folder);

      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudinaryCloudName}/image/upload`, {
        method: 'POST',
        body: formData
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(`Cloudinary upload failed: ${errData?.error?.message || res.statusText}`);
      }

      const data = await res.json();
      return data.secure_url;
    }

    // Secondary fallback for local offline testing only
    console.warn("Cloudinary credentials missing in .env. Falling back to object URL.");
    return URL.createObjectURL(file);
  } catch (err) {
    console.error("Image upload critical failure:", err);
    throw err;
  }
};

// ==========================================
// 2. SEED INITIALIZER FOR DATABASE
// ==========================================
export const forceSyncDatabase = async () => {
  // No-op for performance
};

export const seedDatabaseIfEmpty = async () => {
  if (localStorage.getItem('kukooo_db_seeded') === 'true') return;
  if (!isSupabaseConfigured || !supabase) {
    localStorage.setItem('kukooo_db_seeded', 'true');
    return;
  }
  try {
    const role = await getAuthenticatedStaffRole();
    if (role !== 'manager') return;

    const { data: cats } = await supabase.from('categories').select('id').limit(1);
    if (cats && cats.length > 0) {
      localStorage.setItem('kukooo_db_seeded', 'true');
      return;
    }

    console.log("Seeding to Supabase in background...");
    const promises = [
      ...INITIAL_CATEGORIES.map((cat, display_order) => supabase.from('categories').upsert({
        id: cat.id,
        name: cat.name,
        image_url: cat.image_url || '',
        display_order
      })),
      ...INITIAL_INGREDIENTS.map(ing => supabase.from('ingredients').upsert(ing)),
      ...INITIAL_BRANCHES.map(br => supabase.from('branches').upsert(br)),
      ...INITIAL_ADDONS.map(addon => supabase.from('addons').upsert({ ...addon, branch_ids: ['branch-chak-104sb'] }))
    ];
    await Promise.allSettled(promises);
    localStorage.setItem('kukooo_db_seeded', 'true');
  } catch (error) {
    console.error("Error seeding Supabase database:", error);
  }
};

// ==========================================
// 3. DATABASE CRUD API (UNIFIED INTERFACE)
// ==========================================

export const getCategories = async () => runDbOperation(
  async () => {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .order('display_order', { ascending: true })
      .order('id', { ascending: true });
    if (error) throw error;
    if (data) localStorage.setItem('kukooo_categories', JSON.stringify(data));
    return data;
  },
  async () => {
    const local = localStorage.getItem('kukooo_categories');
    const categories = local ? JSON.parse(local) : INITIAL_CATEGORIES;
    const orderedCategories = categories.map((category, index) => ({
      ...category,
      display_order: category.display_order !== null
        && category.display_order !== undefined
        && Number.isFinite(Number(category.display_order))
        ? Number(category.display_order)
        : index
    })).sort((a, b) => a.display_order - b.display_order);
    localStorage.setItem('kukooo_categories', JSON.stringify(orderedCategories));
    return orderedCategories;
  }
);

export const saveCategory = async (id, name, image_url = '', display_order = 0) => {
  const localList = JSON.parse(localStorage.getItem('kukooo_categories') || '[]');
  const idx = localList.findIndex(c => c.id === id);
  if (idx >= 0) {
    localList[idx] = { ...localList[idx], name, display_order };
    if (image_url) localList[idx].image_url = image_url;
  } else {
    localList.push({ id, name, image_url, display_order });
  }
  localStorage.setItem('kukooo_categories', JSON.stringify(localList));

  return runDbOperation(
    async () => {
      const payload = { id, name, display_order };
      if (image_url) payload.image_url = image_url;
      const { error } = await supabase.from('categories').upsert(payload);
      if (error) throw error;
    },
    async () => {}
  );
};

export const reorderCategories = async (categories) => {
  const orderedCategories = categories.map((category, display_order) => ({
    ...category,
    display_order
  }));

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.rpc('reorder_categories', {
      p_category_ids: orderedCategories.map(category => category.id)
    });
    if (error) throw error;
  }

  localStorage.setItem('kukooo_categories', JSON.stringify(orderedCategories));
};

export const deleteCategory = async (id) => {
  const localList = JSON.parse(localStorage.getItem('kukooo_categories') || '[]');
  localStorage.setItem('kukooo_categories', JSON.stringify(localList.filter(c => c.id !== id)));

  return runDbOperation(
    async () => { await supabase.from('categories').delete().eq('id', id); },
    async () => {}
  );
};

// --- INGREDIENTS ---
export const getIngredients = async () => runDbOperation(
  async () => {
    const authenticated = await hasSupabaseSession();
    const { data, error } = await supabase
      .from('ingredients')
      .select(authenticated ? '*' : 'id, quantity')
      .order(authenticated ? 'name' : 'id');
    if (error) throw error;
    if (data) localStorage.setItem('kukooo_ingredients', JSON.stringify(data));
    return data;
  },
  async () => {
    const local = localStorage.getItem('kukooo_ingredients');
    if (local) return JSON.parse(local);
    localStorage.setItem('kukooo_ingredients', JSON.stringify(INITIAL_INGREDIENTS));
    return INITIAL_INGREDIENTS;
  }
);

export const saveIngredient = async (ingredient) => {
  const localList = JSON.parse(localStorage.getItem('kukooo_ingredients') || '[]');
  const idx = localList.findIndex(i => i.id === ingredient.id);
  const normalized = {
    ...ingredient,
    quantity: Number(ingredient.quantity ?? ingredient.stock_quantity ?? 0),
    stock_quantity: Number(ingredient.stock_quantity ?? ingredient.quantity ?? 0),
    display_unit: ingredient.display_unit || ingredient.unit || 'KG',
    base_unit: ingredient.base_unit || 'Grams',
    conversion_factor: Number(ingredient.conversion_factor) || 1000
  };
  if (idx >= 0) localList[idx] = normalized; else localList.push(normalized);
  localStorage.setItem('kukooo_ingredients', JSON.stringify(localList));

  return runDbOperation(
    async () => { await supabase.from('ingredients').upsert(normalized); },
    async () => {}
  );
};

export const deleteIngredient = async (id) => {
  const localList = JSON.parse(localStorage.getItem('kukooo_ingredients') || '[]');
  localStorage.setItem('kukooo_ingredients', JSON.stringify(localList.filter(i => i.id !== id)));

  return runDbOperation(
    async () => { await supabase.from('ingredients').delete().eq('id', id); },
    async () => {}
  );
};

export const subscribeToIngredients = (callback) => {
  if (isSupabaseConfigured && supabase) {
    let channel = null;
    let active = true;
    let interval = null;
    const pollPublicIngredients = async () => {
      try {
        const { data, error } = await supabase.from('ingredients').select('id, quantity').order('id');
        if (error) throw error;
        if (!active) return;
        const next = data || [];
        if (JSON.stringify(next) !== localStorage.getItem('kukooo_ingredients')) {
          localStorage.setItem('kukooo_ingredients', JSON.stringify(next));
          callback(next);
        }
      } catch (error) {
        console.error('Could not refresh public stock availability:', error);
      }
    };

    hasSupabaseSession().then((authenticated) => {
      if (!active) return;
      if (!authenticated) {
        pollPublicIngredients();
        interval = setInterval(pollPublicIngredients, 10000);
        return;
      }
      channel = supabase.channel('public:ingredients')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ingredients' }, async () => {
          const { data, error } = await supabase.from('ingredients').select('*').order('name');
          if (error) {
            console.error('Could not refresh staff ingredients:', error);
            return;
          }
          if (data) {
            localStorage.setItem('kukooo_ingredients', JSON.stringify(data));
            callback(data);
          }
        })
        .subscribe();
    }).catch((error) => {
      console.error('Could not initialize ingredient updates:', error);
    });

    return () => {
      active = false;
      if (interval) clearInterval(interval);
      if (channel) supabase.removeChannel(channel);
    };
  }
  let lastStr = localStorage.getItem('kukooo_ingredients') || '';
  const interval = setInterval(() => {
    const raw = localStorage.getItem('kukooo_ingredients') || '[]';
    if (raw !== lastStr) {
      lastStr = raw;
      callback(JSON.parse(raw));
    }
  }, 3000);
  return () => clearInterval(interval);
};

export const updateIngredientStock = async (id, newQuantity) => {
  const localList = JSON.parse(localStorage.getItem('kukooo_ingredients') || '[]');
  const idx = localList.findIndex(p => p.id.toString() === id.toString());
  const parsedQty = Number(newQuantity) || 0;
  if (idx >= 0) {
    localList[idx].quantity = parsedQty;
    localList[idx].stock_quantity = parsedQty;
    localStorage.setItem('kukooo_ingredients', JSON.stringify(localList));
  }

  return runDbOperation(
    async () => {
      // Update both quantity and stock_quantity so both old and new schema setups work seamlessly
      await supabase
        .from('ingredients')
        .update({ 
          quantity: parsedQty,
          stock_quantity: parsedQty 
        })
        .eq('id', id.toString());
    },
    async () => {}
  );
};

// --- PRODUCTS (MENU ITEMS) ---
export const getProducts = async () => runDbOperation(
  async () => {
    const authenticated = await hasSupabaseSession();
    const publicColumns = 'id, name, description, price, category_id, image_url, is_available, quantity, is_deal, deal_items, homepage_sections, branch_ids, has_sizes, sizes, ingredient_ids';
    const { data, error } = await supabase
      .from('products')
      .select(authenticated ? '*' : publicColumns)
      .order('id');
    if (error) throw error;
    const mapped = data.map(d => ({ ...d, branch_ids: d.branch_ids || ['branch-chak-104sb'] }));
    localStorage.setItem('kukooo_products', JSON.stringify(mapped));
    return mapped;
  },
  async () => {
    const local = localStorage.getItem('kukooo_products');
    if (local) return JSON.parse(local).map(p => ({ ...p, branch_ids: p.branch_ids || ['branch-chak-104sb'] }));
    const mappedInit = INITIAL_PRODUCTS.map(p => ({ ...p, branch_ids: ['branch-chak-104sb'] }));
    localStorage.setItem('kukooo_products', JSON.stringify(mappedInit));
    return mappedInit;
  }
);

export const saveProduct = async (product) => {
  const payload = {
    id: product.id.toString(),
    name: product.name,
    description: product.description || '',
    price: parseFloat(product.price),
    cost: parseFloat(product.cost || 0),
    category_id: product.category_id,
    image_url: product.image_url,
    is_available: !!product.is_available,
    quantity: parseInt(product.quantity || 0, 10),
    is_deal: !!product.is_deal,
    deal_items: product.deal_items || [],
    homepage_sections: product.homepage_sections || [],
    branch_ids: product.branch_ids || ['branch-chak-104sb'],
    has_sizes: !!product.has_sizes,
    sizes: product.sizes || [],
    ingredient_ids: product.ingredient_ids || []
  };

  const localList = JSON.parse(localStorage.getItem('kukooo_products') || '[]');
  const idx = localList.findIndex(p => p.id.toString() === payload.id);
  if (idx >= 0) localList[idx] = payload; else localList.push(payload);
  localStorage.setItem('kukooo_products', JSON.stringify(localList));

  return runDbOperation(
    async () => { await supabase.from('products').upsert(payload); },
    async () => {}
  );
};

export const deleteProduct = async (id) => {
  const idStr = id.toString();
  const localList = JSON.parse(localStorage.getItem('kukooo_products') || '[]');
  localStorage.setItem('kukooo_products', JSON.stringify(localList.filter(p => p.id.toString() !== idStr)));

  return runDbOperation(
    async () => { await supabase.from('products').delete().eq('id', idStr); },
    async () => {}
  );
};

export const subscribeToProducts = (callback) => {
  if (isSupabaseConfigured && supabase) {
    let channel = null;
    let active = true;
    let interval = null;
    const publicColumns = 'id, name, description, price, category_id, image_url, is_available, quantity, is_deal, deal_items, homepage_sections, branch_ids, has_sizes, sizes, ingredient_ids';
    const pollPublicProducts = async () => {
      try {
        const { data, error } = await supabase
          .from('products')
          .select(publicColumns)
          .order('id');
        if (error) throw error;
        if (!active) return;
        const mapped = (data || []).map(d => ({ ...d, branch_ids: d.branch_ids || ['branch-chak-104sb'] }));
        if (JSON.stringify(mapped) !== localStorage.getItem('kukooo_products')) {
          localStorage.setItem('kukooo_products', JSON.stringify(mapped));
          callback(mapped);
        }
      } catch (error) {
        console.error('Could not refresh public menu data:', error);
      }
    };

    hasSupabaseSession().then((authenticated) => {
      if (!active) return;
      if (!authenticated) {
        pollPublicProducts();
        interval = setInterval(pollPublicProducts, 10000);
        return;
      }
      channel = supabase.channel('public:products')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, async () => {
          const { data, error } = await supabase.from('products').select('*').order('id');
          if (error) {
            console.error('Could not refresh staff products:', error);
            return;
          }
          if (data) {
            const mapped = data.map(d => ({ ...d, branch_ids: d.branch_ids || ['branch-chak-104sb'] }));
            localStorage.setItem('kukooo_products', JSON.stringify(mapped));
            callback(mapped);
          }
        })
        .subscribe();
    }).catch((error) => {
      console.error('Could not initialize product updates:', error);
    });

    return () => {
      active = false;
      if (interval) clearInterval(interval);
      if (channel) supabase.removeChannel(channel);
    };
  }
  let lastStr = localStorage.getItem('kukooo_products') || '';
  const interval = setInterval(() => {
    const raw = localStorage.getItem('kukooo_products') || '[]';
    if (raw !== lastStr) {
      lastStr = raw;
      callback(JSON.parse(raw));
    }
  }, 3000);
  return () => clearInterval(interval);
};

export const updateProductStock = async (id, newQuantity) => {
  const localList = JSON.parse(localStorage.getItem('kukooo_products') || '[]');
  const idx = localList.findIndex(p => p.id.toString() === id.toString());
  if (idx >= 0) {
    localList[idx].quantity = parseInt(newQuantity, 10);
    localStorage.setItem('kukooo_products', JSON.stringify(localList));
  }

  return runDbOperation(
    async () => { await supabase.from('products').update({ quantity: parseInt(newQuantity, 10) }).eq('id', id.toString()); },
    async () => {}
  );
};

// --- OFFERS ---
export const getOffers = async () => runDbOperation(
  async () => {
    const { data, error } = await supabase.from('offers').select('*');
    if (error) throw error;
    if (data) localStorage.setItem('kukooo_offers', JSON.stringify(data));
    return data;
  },
  async () => {
    const local = localStorage.getItem('kukooo_offers');
    if (local) return JSON.parse(local);
    localStorage.setItem('kukooo_offers', JSON.stringify(INITIAL_OFFERS));
    return INITIAL_OFFERS;
  }
);

export const saveOffer = async (offer) => {
  const payload = {
    id: offer.id.toString(),
    title: offer.title,
    promo_image_url: offer.promo_image_url,
    active_status: !!offer.active_status,
    redirect_type: offer.redirect_type || 'none',
    redirect_target: offer.redirect_target || '',
    branch_ids: offer.branch_ids || ['branch-chak-104sb']
  };

  const localList = JSON.parse(localStorage.getItem('kukooo_offers') || '[]');
  const idx = localList.findIndex(o => o.id.toString() === payload.id);
  if (idx >= 0) localList[idx] = payload; else localList.push(payload);
  localStorage.setItem('kukooo_offers', JSON.stringify(localList));

  return runDbOperation(
    async () => { await supabase.from('offers').upsert(payload); },
    async () => {}
  );
};

export const deleteOffer = async (id) => {
  const localList = JSON.parse(localStorage.getItem('kukooo_offers') || '[]');
  localStorage.setItem('kukooo_offers', JSON.stringify(localList.filter(o => o.id.toString() !== id.toString())));

  return runDbOperation(
    async () => { await supabase.from('offers').delete().eq('id', id.toString()); },
    async () => {}
  );
};

const mergeOrdersWithLocalData = (dbOrders = []) => {
  const localOrders = JSON.parse(localStorage.getItem('kukooo_orders') || '[]');
  return dbOrders.map(dbOrder => {
    const local = localOrders.find(lo => lo.order_id === dbOrder.order_id);
    const firstItem = Array.isArray(dbOrder.items) ? dbOrder.items[0] : null;

    const discountAmount = (dbOrder.discount_amount !== undefined && dbOrder.discount_amount !== null)
      ? Number(dbOrder.discount_amount)
      : (local?.discount_amount !== undefined && local?.discount_amount !== null
          ? Number(local.discount_amount)
          : (Number(firstItem?._order_discount) || 0));

    const voucherCode = dbOrder.voucher_code || local?.voucher_code || firstItem?._order_voucher_code || null;
    const discountType = dbOrder.discount_type || local?.discount_type || firstItem?._order_discount_type || null;
    const discountValue = dbOrder.discount_value !== undefined && dbOrder.discount_value !== null
      ? Number(dbOrder.discount_value)
      : (local?.discount_value ?? (firstItem?._order_discount_value ?? 0));
    const subtotal = dbOrder.subtotal !== undefined && dbOrder.subtotal !== null
      ? Number(dbOrder.subtotal)
      : (local?.subtotal ?? (firstItem?._order_subtotal ?? dbOrder.total_amount));

    return {
      ...local,
      ...dbOrder,
      discount_amount: discountAmount,
      voucher_code: voucherCode,
      discount_type: discountType,
      discount_value: discountValue,
      subtotal: subtotal
    };
  });
};

// --- ORDERS ---
export const fetchOrdersFromSupabase = async ({ startDate, endDate, branchId } = {}) => {
  const staffRole = await getAuthenticatedStaffRole();
  if (!staffRole) {
    throw new Error('Your staff session is not authorized to read orders. Sign in again and verify the staff role in Supabase.');
  }

  let query = supabase
    .from('orders')
    .select('*')
    .order('timestamp', { ascending: false });

  // On-Demand Date Filtering:
  // If specific range provided, query between start and end of those dates
  if (startDate && endDate) {
    const rangeStart = new Date(`${startDate}T00:00:00`);
    const rangeEnd = new Date(`${endDate}T23:59:59.999`);
    if (Number.isNaN(rangeStart.getTime()) || Number.isNaN(rangeEnd.getTime())) {
      throw new Error('Invalid order date range.');
    }
    query = query
      .gte('timestamp', rangeStart.toISOString())
      .lte('timestamp', rangeEnd.toISOString());
  } else if (startDate) {
    const rangeStart = new Date(`${startDate}T00:00:00`);
    if (Number.isNaN(rangeStart.getTime())) throw new Error('Invalid order start date.');
    query = query.gte('timestamp', rangeStart.toISOString());
  } else {
    // Default to TODAY's orders only (saving 95%+ bandwidth)
    const { startOfToday } = getTodayDateRange();
    query = query.gte('timestamp', startOfToday);
  }

  if (branchId && branchId !== 'All') {
    query = query.eq('branch_id', branchId);
  }

  const { data, error } = await query;
  if (error) throw error;

  return mergeOrdersWithLocalData(data || [])
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
};

export const getOrders = async (range) => {
  if (isSupabaseConfigured && supabase) {
    return fetchOrdersFromSupabase(range);
  }

  const local = localStorage.getItem('kukooo_orders');
  if (local) return JSON.parse(local).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  localStorage.setItem('kukooo_orders', JSON.stringify(INITIAL_ORDERS));
  return INITIAL_ORDERS;
};

export const getOrdersByDateRange = async (startDate, endDate, branchId = 'All') => {
  return fetchOrdersFromSupabase({ startDate, endDate, branchId });
};

export const placeOrderInDB = async (order, allProducts = []) => {
  // Embed discount information inside items payload so it is never lost
  // even if custom Postgres columns don't exist yet.
  const itemsWithMeta = (order.items || []).map((it, idx) => {
    if (idx === 0) {
      return {
        ...it,
        _order_discount: Number(order.discount_amount) || 0,
        _order_voucher_code: order.voucher_code || null,
        _order_discount_type: order.discount_type || null,
        _order_discount_value: Number(order.discount_value) || 0,
        _order_subtotal: Number(order.subtotal) || Number(order.total_amount) || 0
      };
    }
    return it;
  });

  const fullOrder = {
    ...order,
    items: itemsWithMeta
  };

  if (isSupabaseConfigured && supabase) {
    // -----------------------------------------------------------------------
    // SUPABASE PATH
    // -----------------------------------------------------------------------
    // When Supabase is configured we rely on it as the source of truth.
    // We do NOT bulk-write all orders to localStorage (that caused the
    // "Setting the value of 'kukooo_orders' exceeded the quota" error).
    // We only keep a tiny local record of this single new order so the UI
    // can optimistically show it before the next getOrders() call.
    try {
      const authenticated = await hasSupabaseSession();

      // Insert the full order (with itemsWithMeta) to Supabase.
      // BUG FIX: previously `order` (without metadata) was sent instead of `fullOrder`.
      const buildInsertPayload = (src) => ({
        order_id: src.order_id,
        customer_name: src.customer_name,
        customer_phone: src.customer_phone,
        customer_address: src.customer_address || '',
        table_number: src.table_number || null,
        items: src.items,
        total_amount: parseFloat(src.total_amount) || 0,
        subtotal: parseFloat(src.subtotal) || parseFloat(src.total_amount) || 0,
        order_type: src.order_type || 'Takeaway',
        status: src.status || 'Pending',
        payment_status: src.payment_status || 'unpaid',
        source: src.source || 'Web',
        timestamp: src.timestamp || new Date().toISOString(),
        branch_id: src.branch_id || 'branch-chak-104sb',
        delivery_fee: parseFloat(src.delivery_fee) || 0,
        special_instructions: src.special_instructions || '',
        voucher_code: src.voucher_code || null,
        discount_amount: parseFloat(src.discount_amount) || 0,
        discount_type: src.discount_type || null,
        discount_value: parseFloat(src.discount_value) || 0,
        customer_coords: src.customer_coords || null,
        delivery_distance: parseFloat(src.delivery_distance) || 0,
        is_edited: false,
        tracking_token: src.tracking_token || null
      });

      const { error: insertError } = await supabase.from('orders').insert(buildInsertPayload(fullOrder));
      if (insertError) {
        console.warn('First insert attempt failed, trying minimal payload:', insertError.message);
        // Minimal fallback – only required columns
        const minimalPayload = {
          order_id: fullOrder.order_id,
          customer_name: fullOrder.customer_name,
          customer_phone: fullOrder.customer_phone,
          customer_address: fullOrder.customer_address || '',
          items: fullOrder.items,
          total_amount: parseFloat(fullOrder.total_amount) || 0,
          order_type: fullOrder.order_type || 'Takeaway',
          status: fullOrder.status || 'Pending',
          timestamp: fullOrder.timestamp || new Date().toISOString(),
          branch_id: fullOrder.branch_id || 'branch-chak-104sb',
          tracking_token: fullOrder.tracking_token || null
        };
        const { error: fallbackErr } = await supabase.from('orders').insert(minimalPayload);
        if (fallbackErr) throw fallbackErr;
      }

      // For anon (public) orders the DB trigger `deduct_public_order_stock`
      // handles inventory deduction server-side, so we skip client-side deduction
      // to avoid double-counting. Authenticated staff orders are placed via the
      // POS and stock is managed separately there.
      if (authenticated) {
        // Staff placed order: deduct stock client-side AND push to DB.
        const productsList = (allProducts && allProducts.length > 0)
          ? allProducts
          : JSON.parse(localStorage.getItem('kukooo_products') || '[]');
        const { ingredientDeductions, productDeductions } = calculateOrderDeductions(order.items || [], productsList);

        let localIngredients = JSON.parse(localStorage.getItem('kukooo_ingredients') || '[]');
        localIngredients = applyIngredientStockChange(localIngredients, ingredientDeductions, false);
        localStorage.setItem('kukooo_ingredients', JSON.stringify(localIngredients));

        let localProducts = JSON.parse(localStorage.getItem('kukooo_products') || '[]');
        localProducts = applyProductStockChange(localProducts, productDeductions, false);
        localStorage.setItem('kukooo_products', JSON.stringify(localProducts));

        await Promise.allSettled([
          ...Object.keys(ingredientDeductions).map(async (ingId) => {
            const found = localIngredients.find(i => i.id === ingId);
            if (found) await supabase.from('ingredients').update({ quantity: found.quantity }).eq('id', ingId);
          }),
          ...Object.keys(productDeductions).map(async (pId) => {
            const found = localProducts.find(p => p.id.toString() === pId.toString());
            if (found) await supabase.from('products').update({ quantity: found.quantity }).eq('id', pId);
          })
        ]);
      }

      return;
    } catch (err) {
      console.warn('Supabase order placement error:', err);
      throw err;
    }
  }

  // -------------------------------------------------------------------------
  // LOCAL STORAGE FALLBACK PATH (no Supabase configured)
  // -------------------------------------------------------------------------
  // 1. Record order in localStorage
  try {
    const ordersList = JSON.parse(localStorage.getItem('kukooo_orders') || '[]');
    ordersList.unshift(fullOrder);
    localStorage.setItem('kukooo_orders', JSON.stringify(ordersList));
  } catch (storageErr) {
    console.warn('localStorage quota reached, clearing old orders:', storageErr);
    // If quota is still exceeded with just this order, clear old orders and retry
    try {
      localStorage.setItem('kukooo_orders', JSON.stringify([fullOrder]));
    } catch (e) {
      console.error('Cannot save order to localStorage even after clearing:', e);
    }
  }

  // 2. Deduct stock locally
  const productsList = (allProducts && allProducts.length > 0)
    ? allProducts
    : JSON.parse(localStorage.getItem('kukooo_products') || '[]');
  const { ingredientDeductions, productDeductions } = calculateOrderDeductions(order.items || [], productsList);

  let localIngredients = JSON.parse(localStorage.getItem('kukooo_ingredients') || '[]');
  localIngredients = applyIngredientStockChange(localIngredients, ingredientDeductions, false);
  localStorage.setItem('kukooo_ingredients', JSON.stringify(localIngredients));

  let localProducts = JSON.parse(localStorage.getItem('kukooo_products') || '[]');
  localProducts = applyProductStockChange(localProducts, productDeductions, false);
  localStorage.setItem('kukooo_products', JSON.stringify(localProducts));
};

export const updateOrderStatusInDB = async (orderId, newStatus, allProducts = [], existingOrder = null) => {
  // 1. Get the order to inspect previous status and items
  const localOrders = JSON.parse(localStorage.getItem('kukooo_orders') || '[]');
  const orderIndex = localOrders.findIndex(o => o.order_id === orderId);
  let targetOrder = existingOrder || (orderIndex >= 0 ? localOrders[orderIndex] : null);

  // Fallback query to Supabase if order is missing locally
  if (!targetOrder && isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.from('orders').select('*').eq('order_id', orderId).maybeSingle();
      if (error) throw error;
      if (data) targetOrder = data;
    } catch (e) {
      console.error("Could not fetch order from Supabase:", e);
      throw e;
    }
  }

  const prevStatus = (targetOrder?.status || '').toLowerCase();
  const nextStatus = (newStatus || '').toLowerCase();
  const isBecomingCancelled = prevStatus !== 'cancelled' && nextStatus === 'cancelled';
  const isUncancelling = prevStatus === 'cancelled' && nextStatus !== 'cancelled';

  // 2. Update order status in localStorage ONLY in offline fallback mode.
  // In Supabase mode, localStorage is no longer the order store, so we skip
  // this write to avoid stale data and quota growth.
  if (!isSupabaseConfigured && orderIndex >= 0) {
    localOrders[orderIndex].status = newStatus;
    localStorage.setItem('kukooo_orders', JSON.stringify(localOrders));
  }

  // 3. Compute inventory adjustments if order is cancelled or uncancelled
  let ingredientDeductions = {};
  let productDeductions = {};
  let localIngredients = JSON.parse(localStorage.getItem('kukooo_ingredients') || '[]');
  let localProducts = JSON.parse(localStorage.getItem('kukooo_products') || '[]');

  if (targetOrder && (isBecomingCancelled || isUncancelling)) {
    const productsList = (allProducts && allProducts.length > 0)
      ? allProducts
      : localProducts;

    const deductions = calculateOrderDeductions(targetOrder.items || [], productsList);
    ingredientDeductions = deductions.ingredientDeductions;
    productDeductions = deductions.productDeductions;

    // Adjust ingredients in localStorage (return if cancelled, re-deduct if uncancelled)
    localIngredients = applyIngredientStockChange(localIngredients, ingredientDeductions, isBecomingCancelled);
    localStorage.setItem('kukooo_ingredients', JSON.stringify(localIngredients));

    // Adjust products in localStorage (return if cancelled, re-deduct if uncancelled)
    localProducts = applyProductStockChange(localProducts, productDeductions, isBecomingCancelled);
    localStorage.setItem('kukooo_products', JSON.stringify(localProducts));
  }

  // 4. Persist to Supabase if configured
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: updatedOrder, error: orderUpdateError } = await supabase
        .from('orders')
        .update({ status: newStatus })
        .eq('order_id', orderId)
        .select('order_id')
        .maybeSingle();
      if (orderUpdateError) throw orderUpdateError;
      if (!updatedOrder) throw new Error(`Order ${orderId} was not updated. Check the staff role and orders_staff_update policy.`);

      const stockUpdates = [];

      if (targetOrder && (isBecomingCancelled || isUncancelling)) {
        stockUpdates.push(...Object.keys(ingredientDeductions).map(async (ingId) => {
          const found = localIngredients.find(i => String(i.id) === String(ingId));
          if (found) {
            const { error } = await supabase.from('ingredients').update({ quantity: found.quantity }).eq('id', String(ingId));
            if (error) throw error;
          }
        }));

        stockUpdates.push(...Object.keys(productDeductions).map(async (pId) => {
          const found = localProducts.find(p => String(p.id) === String(pId));
          if (found) {
            const { error } = await supabase.from('products').update({ quantity: found.quantity }).eq('id', String(pId));
            if (error) throw error;
          }
        }));
      }

      await Promise.all(stockUpdates);
    } catch (err) {
      console.warn("Supabase order status update error:", err);
      throw err;
    }
  }
};

export const updateOrderDetailsInDB = async (orderId, updatedItems, newTotal, extraFields = {}) => {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('orders')
      .update({ items: updatedItems, total_amount: parseFloat(newTotal), ...extraFields })
      .eq('order_id', orderId)
      .select('order_id')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error(`Order ${orderId} was not updated. Check the staff role and orders_staff_update policy.`);
    return;
  }

  const list = await getOrders();
  const index = list.findIndex(o => o.order_id === orderId);
  if (index >= 0) {
    list[index].items = updatedItems;
    list[index].total_amount = parseFloat(newTotal);
    Object.assign(list[index], extraFields);
    localStorage.setItem('kukooo_orders', JSON.stringify(list));
  }
};

export const deleteOrderInDB = async (orderId) => {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('orders')
      .delete()
      .eq('order_id', orderId)
      .select('order_id')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error(`Order ${orderId} was not deleted. Only a manager can delete orders.`);
    return;
  }

  const list = await getOrders();
  localStorage.setItem('kukooo_orders', JSON.stringify(list.filter(o => o.order_id !== orderId)));
};

// --- ORDER ANALYTICS ARCHIVES ---
export const getArchivedAnalytics = async () => {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('order_analytics_archives').select('*');
    if (error) throw error;
    return data || [];
  }

  const local = localStorage.getItem('kukooo_order_archives');
  return local ? JSON.parse(local) : [];
};

export const archiveOrderAnalytics = async ({ startDate, endDate, branchId = 'All', ordersToArchive = [] }) => {
  if (!ordersToArchive || ordersToArchive.length === 0) return { count: 0, archiveId: null };

  const totalOrders = ordersToArchive.length;
  let completedOrders = 0;
  let cancelledOrders = 0;
  let grossRevenue = 0;
  let totalCost = 0;
  let totalDiscounts = 0;
  let totalDeliveryFees = 0;
  const orderTypes = { 'Dine-In': 0, 'Delivery': 0, 'Takeaway': 0 };
  const itemMap = {};

  ordersToArchive.forEach(o => {
    const statusLower = (o.status || '').toLowerCase();
    if (statusLower === 'cancelled') {
      cancelledOrders++;
    } else {
      completedOrders++;
      grossRevenue += (Number(o.total_amount) || 0);
      totalDiscounts += (Number(o.discount_amount) || 0);
      totalDeliveryFees += (Number(o.delivery_fee) || 0);

      const typeLower = (o.order_type || '').toLowerCase();
      if (typeLower === 'dine-in') orderTypes['Dine-In'] = (orderTypes['Dine-In'] || 0) + 1;
      else if (typeLower === 'delivery') orderTypes['Delivery'] = (orderTypes['Delivery'] || 0) + 1;
      else orderTypes['Takeaway'] = (orderTypes['Takeaway'] || 0) + 1;

      if (o.items) {
        o.items.forEach(it => {
          totalCost += (Number(it.unitCost) || 0) * (Number(it.quantity) || 1);
          const name = it.name || 'Unknown Item';
          const sizeName = it.size?.name || (typeof it.size === 'string' ? it.size : '') || '';
          const itemKey = sizeName ? `${name}:::${sizeName}` : name;
          if (!itemMap[itemKey]) itemMap[itemKey] = { name, size: sizeName, quantity: 0, revenue: 0 };
          itemMap[itemKey].quantity += (Number(it.quantity) || 1);
          itemMap[itemKey].revenue += ((Number(it.price) || 0) * (Number(it.quantity) || 1));
        });
      }
    }
  });

  const netProfit = grossRevenue - totalCost;
  const itemBreakdown = Object.values(itemMap);

  const archiveId = `archive_${startDate || 'earliest'}_${endDate || 'latest'}_${branchId}_${Date.now()}`;
  const archivePayload = {
    id: archiveId,
    start_date: startDate || '2020-01-01',
    end_date: endDate || new Date().toISOString().split('T')[0],
    branch_id: branchId,
    total_orders: totalOrders,
    completed_orders: completedOrders,
    cancelled_orders: cancelledOrders,
    gross_revenue: grossRevenue,
    total_cost: totalCost,
    net_profit: netProfit,
    total_discounts: totalDiscounts,
    total_delivery_fees: totalDeliveryFees,
    order_types: orderTypes,
    item_breakdown: itemBreakdown,
    order_ids: ordersToArchive.map(order => String(order.order_id)),
    archived_at: new Date().toISOString()
  };

  if (isSupabaseConfigured && supabase) {
    if (await getAuthenticatedStaffRole() !== 'manager') {
      throw new Error('Only an authenticated manager can archive order analytics.');
    }
    const { error } = await supabase.from('order_analytics_archives').upsert(archivePayload);
    if (error) throw error;

    // Prune archived orders from active orders table in batches of 200
    const orderIds = ordersToArchive.map(order => String(order.order_id));
    for (let i = 0; i < orderIds.length; i += 200) {
      const batch = orderIds.slice(i, i + 200);
      const { error: delError } = await supabase
        .from('orders')
        .delete()
        .in('order_id', batch);
      if (delError) console.warn("Pruning archived orders warning:", delError);
    }
  } else {
    const archives = JSON.parse(localStorage.getItem('kukooo_order_archives') || '[]');
    archives.push(archivePayload);
    localStorage.setItem('kukooo_order_archives', JSON.stringify(archives));

    const localOrders = JSON.parse(localStorage.getItem('kukooo_orders') || '[]');
    const pruneSet = new Set(ordersToArchive.map(o => String(o.order_id)));
    localStorage.setItem('kukooo_orders', JSON.stringify(localOrders.filter(o => !pruneSet.has(String(o.order_id)))));
  }

  return { count: ordersToArchive.length, archiveId };
};

export const deleteArchivedAnalytics = async (archiveId) => {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('order_analytics_archives')
      .delete()
      .eq('id', archiveId)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error(`Archive ${archiveId} was not deleted. Verify the manager role and archives_manager_access policy.`);
    return;
  }

  const localArchives = JSON.parse(localStorage.getItem('kukooo_order_archives') || '[]');
  const updated = localArchives.filter(a => a.id !== archiveId);
  localStorage.setItem('kukooo_order_archives', JSON.stringify(updated));
};

export const clearAllArchivedAnalytics = async () => {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('order_analytics_archives').delete().neq('id', 'keep_nothing');
    if (error) throw error;
    return;
  }

  localStorage.removeItem('kukooo_order_archives');
};

// --- FOOD WASTAGE MANAGEMENT ---
export const getFoodWastage = async () => runDbOperation(
  async () => {
    // 1. Try public.homepage_sections_doc for cloud persistence
    try {
      const { data } = await supabase
        .from('homepage_sections_doc')
        .select('sections')
        .eq('id', '_food_wastage_records_')
        .single();
      if (data && Array.isArray(data.sections)) {
        localStorage.setItem('kukooo_food_wastage', JSON.stringify(data.sections));
        return data.sections;
      }
    } catch (e) {
      console.warn("Could not load food wastage from cloud doc:", e);
    }
    const local = localStorage.getItem('kukooo_food_wastage');
    return local ? JSON.parse(local) : [];
  },
  async () => {
    const local = localStorage.getItem('kukooo_food_wastage');
    return local ? JSON.parse(local) : [];
  }
);

export const recordFoodWastage = async (entry) => {
  const wasteId = entry.id || `waste_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const qty = Math.max(1, Number(entry.quantity) || 1);
  const unitCost = Number(entry.unit_cost) || 0;
  const totalCost = Number(entry.total_cost) || (qty * unitCost);
  const sizeName = entry.size_name || null;

  const payload = {
    id: wasteId,
    item_type: entry.item_type || 'ingredient', // 'ingredient' | 'product'
    item_id: entry.item_id ? String(entry.item_id) : '',
    item_name: entry.item_name || 'Unnamed Item',
    size_name: sizeName,
    quantity: qty,
    unit_cost: unitCost,
    total_cost: totalCost,
    reason: entry.reason || 'Expired',
    notes: entry.notes || '',
    branch_id: entry.branch_id || 'branch-chak-104sb',
    timestamp: entry.timestamp || new Date().toISOString(),
    created_at: new Date().toISOString()
  };

  const localList = JSON.parse(localStorage.getItem('kukooo_food_wastage') || '[]');
  const updatedList = [payload, ...localList];
  localStorage.setItem('kukooo_food_wastage', JSON.stringify(updatedList));

  try {
    if (payload.item_type === 'ingredient' && payload.item_id) {
      const ingredients = JSON.parse(localStorage.getItem('kukooo_ingredients') || '[]');
      const found = ingredients.find(ing => String(ing.id) === payload.item_id);
      if (found) {
        const newQty = Math.max(0, (Number(found.quantity) || 0) - qty);
        found.quantity = newQty;
        localStorage.setItem('kukooo_ingredients', JSON.stringify(ingredients));
        await updateIngredientStock(payload.item_id, newQty);
      }
    } else if (payload.item_type === 'product' && payload.item_id) {
      const products = JSON.parse(localStorage.getItem('kukooo_products') || '[]');
      const syntheticOrderItem = {
        product_id: payload.item_id,
        quantity: qty,
        size: sizeName ? { name: sizeName } : null
      };
      const deductions = calculateOrderDeductions([syntheticOrderItem], products);

      let localIngredients = JSON.parse(localStorage.getItem('kukooo_ingredients') || '[]');
      localIngredients = applyIngredientStockChange(localIngredients, deductions.ingredientDeductions, false);
      localStorage.setItem('kukooo_ingredients', JSON.stringify(localIngredients));

      let localProducts = JSON.parse(localStorage.getItem('kukooo_products') || '[]');
      localProducts = applyProductStockChange(localProducts, deductions.productDeductions, false);
      localStorage.setItem('kukooo_products', JSON.stringify(localProducts));

      if (Object.keys(deductions.ingredientDeductions).length > 0 && isSupabaseConfigured && supabase) {
        await Promise.all(Object.keys(deductions.ingredientDeductions).map(async (ingId) => {
          const ingredient = localIngredients.find(i => String(i.id) === String(ingId));
          if (ingredient) {
            await supabase.from('ingredients').update({ quantity: ingredient.quantity }).eq('id', String(ingId));
          }
        }));
      }

      if (Object.keys(deductions.productDeductions).length > 0 && isSupabaseConfigured && supabase) {
        await Promise.all(Object.keys(deductions.productDeductions).map(async (pId) => {
          const product = localProducts.find(p => String(p.id) === String(pId));
          if (product) {
            await supabase.from('products').update({ quantity: product.quantity }).eq('id', String(pId));
          }
        }));
      }
    }
  } catch (stockErr) {
    console.warn('Stock deduction warning for food wastage:', stockErr);
  }

  await runDbOperation(
    async () => {
      await supabase.from('homepage_sections_doc').upsert({
        id: '_food_wastage_records_',
        sections: updatedList
      });
    },
    async () => {}
  );

  return payload;
};

export const deleteFoodWastage = async (wasteId) => {
  const localList = JSON.parse(localStorage.getItem('kukooo_food_wastage') || '[]');
  const target = localList.find(w => w.id === wasteId);
  const updatedList = localList.filter(w => w.id !== wasteId);
  localStorage.setItem('kukooo_food_wastage', JSON.stringify(updatedList));

  if (target) {
    try {
      if (target.item_type === 'ingredient' && target.item_id) {
        const ingredients = JSON.parse(localStorage.getItem('kukooo_ingredients') || '[]');
        const found = ingredients.find(ing => String(ing.id) === String(target.item_id));
        if (found) {
          const newQty = Number(found.quantity) || 0;
          found.quantity = Math.max(0, newQty + Number(target.quantity || 0));
          localStorage.setItem('kukooo_ingredients', JSON.stringify(ingredients));
          await updateIngredientStock(target.item_id, found.quantity);
        }
      } else if (target.item_type === 'product' && target.item_id) {
        const products = JSON.parse(localStorage.getItem('kukooo_products') || '[]');
        const syntheticOrderItem = {
          product_id: target.item_id,
          quantity: Number(target.quantity) || 1,
          size: target.size_name ? { name: target.size_name } : null
        };
        const deductions = calculateOrderDeductions([syntheticOrderItem], products);

        let localIngredients = JSON.parse(localStorage.getItem('kukooo_ingredients') || '[]');
        localIngredients = applyIngredientStockChange(localIngredients, deductions.ingredientDeductions, true);
        localStorage.setItem('kukooo_ingredients', JSON.stringify(localIngredients));

        let localProducts = JSON.parse(localStorage.getItem('kukooo_products') || '[]');
        localProducts = applyProductStockChange(localProducts, deductions.productDeductions, true);
        localStorage.setItem('kukooo_products', JSON.stringify(localProducts));

        if (Object.keys(deductions.ingredientDeductions).length > 0 && isSupabaseConfigured && supabase) {
          await Promise.all(Object.keys(deductions.ingredientDeductions).map(async (ingId) => {
            const ingredient = localIngredients.find(i => String(i.id) === String(ingId));
            if (ingredient) {
              await supabase.from('ingredients').update({ quantity: ingredient.quantity }).eq('id', String(ingId));
            }
          }));
        }

        if (Object.keys(deductions.productDeductions).length > 0 && isSupabaseConfigured && supabase) {
          await Promise.all(Object.keys(deductions.productDeductions).map(async (pId) => {
            const product = localProducts.find(p => String(p.id) === String(pId));
            if (product) {
              await supabase.from('products').update({ quantity: product.quantity }).eq('id', String(pId));
            }
          }));
        }
      }
    } catch (stockErr) {
      console.warn('Stock restore warning for food wastage delete:', stockErr);
    }
  }

  return runDbOperation(
    async () => {
      await supabase.from('homepage_sections_doc').upsert({
        id: '_food_wastage_records_',
        sections: updatedList
      });
    },
    async () => {}
  );
};


export const subscribeToOrders = (callback, onError = console.error) => {
  if (isSupabaseConfigured && supabase) {
    let channel = null;
    let active = true;
    let currentOrders = [];

    // 1. Initial load: fetch today's orders only
    fetchOrdersFromSupabase()
      .then((todayOrders) => {
        if (!active) return;
        currentOrders = Array.isArray(todayOrders) ? todayOrders : [];
        callback(currentOrders);
      })
      .catch((err) => {
        if (active) onError(err);
      });

    // 2. Realtime subscription: delta-only updates (no polling, no full scans)
    getAuthenticatedStaffRole().then((role) => {
      if (!active) return;
      if (!role) {
        onError(new Error('No authorized staff session is available for live order updates.'));
        return;
      }

      channel = supabase.channel('public:orders')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (payload) => {
          if (!active) return;
          const { eventType, new: newRecord, old: oldRecord } = payload;
          const { todayDateStr } = getTodayDateRange();

          if (eventType === 'INSERT' && newRecord) {
            const orderDate = newRecord.timestamp ? newRecord.timestamp.split('T')[0] : '';
            // Only add to today's active list if it belongs to today
            if (!orderDate || orderDate === todayDateStr) {
              const formatted = mergeOrdersWithLocalData([newRecord])[0];
              currentOrders = [
                formatted,
                ...currentOrders.filter(o => o.order_id !== formatted.order_id)
              ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
              callback([...currentOrders]);
            }
          } else if (eventType === 'UPDATE' && newRecord) {
            const formatted = mergeOrdersWithLocalData([newRecord])[0];
            const exists = currentOrders.some(o => o.order_id === formatted.order_id);
            if (exists) {
              currentOrders = currentOrders.map(o =>
                o.order_id === formatted.order_id ? formatted : o
              );
            } else {
              const orderDate = newRecord.timestamp ? newRecord.timestamp.split('T')[0] : '';
              if (!orderDate || orderDate === todayDateStr) {
                currentOrders = [formatted, ...currentOrders].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
              }
            }
            callback([...currentOrders]);
          } else if (eventType === 'DELETE' && oldRecord) {
            currentOrders = currentOrders.filter(o => o.order_id !== oldRecord.order_id);
            callback([...currentOrders]);
          }
        })
        .subscribe((status) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            onError(new Error(`Supabase Realtime order channel status: ${status}`));
          }
        });
    }).catch((error) => {
      if (active) onError(error);
    });

    return () => {
      active = false;
      if (channel) supabase.removeChannel(channel);
    };
  }
  let lastStr = localStorage.getItem('kukooo_orders') || '';
  const interval = setInterval(() => {
    const raw = localStorage.getItem('kukooo_orders') || '[]';
    if (raw !== lastStr) {
      lastStr = raw;
      callback(JSON.parse(raw).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)));
    }
  }, 2000);
  return () => clearInterval(interval);
};

// --- ADDONS ---
export const getAddons = async () => runDbOperation(
  async () => {
    const { data, error } = await supabase.from('addons').select('*');
    if (error) throw error;
    if (data) localStorage.setItem('kukooo_addons', JSON.stringify(data));
    return data;
  },
  async () => {
    const local = localStorage.getItem('kukooo_addons');
    if (local) return JSON.parse(local);
    localStorage.setItem('kukooo_addons', JSON.stringify(INITIAL_ADDONS));
    return INITIAL_ADDONS;
  }
);

export const saveAddon = async (addon) => {
  const idStr = addon.id || `add-${Date.now()}`;
  const payload = { id: idStr, name: addon.name, price: parseFloat(addon.price), type: addon.type, branch_ids: addon.branch_ids || ['branch-chak-104sb'] };
  const localList = JSON.parse(localStorage.getItem('kukooo_addons') || '[]');
  const idx = localList.findIndex(a => a.id === idStr);
  if (idx >= 0) localList[idx] = payload; else localList.push(payload);
  localStorage.setItem('kukooo_addons', JSON.stringify(localList));

  return runDbOperation(
    async () => { await supabase.from('addons').upsert(payload); },
    async () => {}
  );
};

export const deleteAddon = async (id) => {
  const localList = JSON.parse(localStorage.getItem('kukooo_addons') || '[]');
  localStorage.setItem('kukooo_addons', JSON.stringify(localList.filter(a => a.id !== id)));

  return runDbOperation(
    async () => { await supabase.from('addons').delete().eq('id', id); },
    async () => {}
  );
};

// --- HOMEPAGE SECTIONS ---
export const getHomepageSections = async () => runDbOperation(
  async () => {
    const { data, error } = await supabase
      .from('homepage_sections_doc')
      .select('sections')
      .eq('id', '_homepage_sections_')
      .maybeSingle();
    if (error) throw error;
    let sections = data ? data.sections : [...INITIAL_HOMEPAGE_SECTIONS];
    if (!data && await hasSupabaseSession()) {
      const { error: insertError } = await supabase
        .from('homepage_sections_doc')
        .insert({ id: '_homepage_sections_', sections });
      if (insertError) throw insertError;
    }
    if (sections) localStorage.setItem('kukooo_homepage_sections', JSON.stringify(sections));
    return sections;
  },
  async () => {
    const local = localStorage.getItem('kukooo_homepage_sections');
    if (local) return JSON.parse(local);
    localStorage.setItem('kukooo_homepage_sections', JSON.stringify(INITIAL_HOMEPAGE_SECTIONS));
    return INITIAL_HOMEPAGE_SECTIONS;
  }
);

export const saveHomepageSection = async (section) => {
  const payload = { id: section.id.toString(), name: section.name, type: 'products', is_active: !!section.is_active, branch_ids: section.branch_ids || ['branch-chak-104sb'] };
  const localList = JSON.parse(localStorage.getItem('kukooo_homepage_sections') || '[]');
  const idx = localList.findIndex(s => s.id === payload.id);
  if (idx >= 0) localList[idx] = payload; else localList.push(payload);
  localStorage.setItem('kukooo_homepage_sections', JSON.stringify(localList));

  return runDbOperation(
    async () => {
      await supabase.from('homepage_sections_doc').upsert({ id: '_homepage_sections_', sections: localList });
    },
    async () => {}
  );
};

export const deleteHomepageSection = async (id) => {
  const localList = JSON.parse(localStorage.getItem('kukooo_homepage_sections') || '[]');
  const remaining = localList.filter(s => s.id !== id);
  localStorage.setItem('kukooo_homepage_sections', JSON.stringify(remaining));

  return runDbOperation(
    async () => {
      await supabase.from('homepage_sections_doc').update({ sections: remaining }).eq('id', '_homepage_sections_');
    },
    async () => {}
  );
};

// --- BRANCHES ---
export const getBranches = async () => runDbOperation(
  async () => {
    const { data, error } = await supabase.from('branches').select('*');
    if (error) throw error;
    const branches = (data || []).map(normalizeBranch);
    localStorage.setItem('kukooo_branches', JSON.stringify(branches));
    return branches;
  },
  async () => {
    const local = localStorage.getItem('kukooo_branches');
    if (local) return JSON.parse(local).map(normalizeBranch);
    localStorage.setItem('kukooo_branches', JSON.stringify(INITIAL_BRANCHES));
    return INITIAL_BRANCHES;
  }
);

export const saveBranch = async (branch) => {
  const deliveryZones = branch.deliveryZones || getDefaultBranchDeliveryZones();
  const branchData = {
    id: branch.id.toString(),
    name: branch.name,
    address: branch.address,
    lat: parseFloat(branch.lat) || 0,
    lng: parseFloat(branch.lng) || 0,
    maps_link: branch.maps_link || ''
  };
  const payload = { ...branchData, delivery_zones: deliveryZones };
  const localPayload = { ...branchData, deliveryZones };
  const localList = JSON.parse(localStorage.getItem('kukooo_branches') || '[]');
  const idx = localList.findIndex(b => b.id === payload.id);
  if (idx >= 0) localList[idx] = localPayload; else localList.push(localPayload);
  localStorage.setItem('kukooo_branches', JSON.stringify(localList));

  return runDbOperation(
    async () => {
      const { error } = await supabase.from('branches').upsert(payload);
      if (error) throw error;
    },
    async () => {}
  );
};

export const deleteBranch = async (id) => {
  const localList = JSON.parse(localStorage.getItem('kukooo_branches') || '[]');
  localStorage.setItem('kukooo_branches', JSON.stringify(localList.filter(b => b.id !== id.toString())));

  return runDbOperation(
    async () => { await supabase.from('branches').delete().eq('id', id.toString()); },
    async () => {}
  );
};

// --- STAFF AUTHENTICATION ---
export const authenticateStaff = async (loginId, password) => {
  const normalizedLogin = loginId.trim().toLowerCase();

  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Configure Supabase Auth before signing in to staff tools.');
  }

  let user;
  let email = normalizedLogin;
  if (normalizedLogin.includes('@')) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    user = data.user;
    email = user?.email || email;
  } else {
    const { data, error } = await supabase.functions.invoke('staff-login', {
      body: { username: normalizedLogin, password }
    });
    if (error) {
      if (error.context instanceof Response) {
        const errorBody = await error.context.json().catch(() => null);
        if (typeof errorBody?.error === 'string') {
          throw new Error(errorBody.error);
        }
      }
      throw error;
    }

    if (typeof data?.access_token !== 'string' || typeof data?.refresh_token !== 'string') {
      throw new Error('Username sign-in did not return an authentication session.');
    }

    const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token
    });
    if (sessionError) throw sessionError;
    user = sessionData.user;
    email = user?.email || '';
  }

  if (!user) {
    throw new Error('Supabase did not return an authenticated staff user.');
  }

  let userDoc = null;
  let roleError = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single();
    userDoc = result.data;
    roleError = result.error;
    if (!roleError || !isTransientAuthError(roleError)) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }

  if (roleError) {
    const cached = getCachedStaffAuth();
    if (isTransientAuthError(roleError) && cached && cached.uid === user.id) {
      return { role: cached.role, email: user.email, uid: user.id };
    }
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    clearCachedStaffAuth();
    throw new Error('This Supabase account has no staff role assigned.', { cause: roleError });
  }
  if (!isValidStaffRole(userDoc?.role)) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    clearCachedStaffAuth();
    throw new Error('This account does not have an authorized staff role.');
  }

  setCachedStaffAuth({ uid: user.id, email: user.email || email, role: userDoc.role });
  return { role: userDoc.role, email: user.email, uid: user.id };
};

export const signOutStaff = async () => {
  clearCachedStaffAuth();
  try {
    localStorage.removeItem('kukooo_session');
  } catch {
    // Ignore storage error
  }
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) {
    if (isTransientAuthError(error)) {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      return;
    }
    throw error;
  }
};

export const getOrderTracking = async (orderId, trackingToken) => {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase.rpc('get_order_tracking', {
    p_order_id: orderId,
    p_tracking_token: trackingToken
  });
  if (error) throw error;
  if (data && data.length > 0) return data[0];

  // If not found in active orders, check if it was archived into historical analytics
  try {
    const { data: archs } = await supabase
      .from('order_analytics_archives')
      .select('archived_at')
      .contains('order_ids', [String(orderId)])
      .limit(1);
    if (archs && archs.length > 0) {
      return {
        order_id: orderId,
        status: 'Completed (Archived)',
        is_archived: true,
        timestamp: archs[0].archived_at,
        message: 'This order was completed and archived over 30 days ago.'
      };
    }
  } catch (archErr) {
    console.warn("Could not check archive for tracked order:", archErr);
  }

  return null;
};
// ==========================================
// 4. VOUCHERS & DISCOUNT PROMO CODES
// ==========================================
export const INITIAL_VOUCHERS = [
  {
    id: 'vouch-welcome50',
    code: 'WELCOME50',
    type: 'price',
    value: 50,
    min_order: 300,
    max_uses: 100,
    times_used: 0,
    is_active: true
  },
  {
    id: 'vouch-kukooo10',
    code: 'KUKOOO10',
    type: 'percentage',
    value: 10,
    min_order: 500,
    max_uses: 50,
    times_used: 0,
    is_active: true
  }
];

export const INITIAL_VOUCHER_SETTINGS = {
  customer_vouchers_enabled: false
};

export const getVouchers = async () => runDbOperation(
  async () => {
    const { data, error } = await supabase.from('vouchers').select('*').order('code');
    if (error) throw error;
    if (data) localStorage.setItem('kukooo_vouchers', JSON.stringify(data));
    return data;
  },
  async () => {
    const local = localStorage.getItem('kukooo_vouchers');
    if (local) return JSON.parse(local);
    localStorage.setItem('kukooo_vouchers', JSON.stringify(INITIAL_VOUCHERS));
    return INITIAL_VOUCHERS;
  }
);

export const saveVoucher = async (voucher) => {
  const idStr = voucher.id || `vouch-${Date.now()}`;
  const payload = {
    ...voucher,
    id: idStr,
    code: (voucher.code || '').trim().toUpperCase(),
    type: voucher.type || 'price',
    value: parseFloat(voucher.value) || 0,
    min_order: parseFloat(voucher.min_order) || 0,
    max_uses: parseInt(voucher.max_uses, 10) || 0,
    times_used: parseInt(voucher.times_used, 10) || 0,
    is_active: voucher.is_active !== false
  };

  const localList = JSON.parse(localStorage.getItem('kukooo_vouchers') || '[]');
  const idx = localList.findIndex(v => v.id === idStr);
  if (idx >= 0) localList[idx] = payload; else localList.push(payload);
  localStorage.setItem('kukooo_vouchers', JSON.stringify(localList));

  return runDbOperation(
    async () => { await supabase.from('vouchers').upsert(payload); },
    async () => {}
  );
};

export const deleteVoucher = async (id) => {
  const localList = JSON.parse(localStorage.getItem('kukooo_vouchers') || '[]');
  localStorage.setItem('kukooo_vouchers', JSON.stringify(localList.filter(v => v.id !== id)));

  return runDbOperation(
    async () => { await supabase.from('vouchers').delete().eq('id', id); },
    async () => {}
  );
};

export const getVoucherSettings = async () => runDbOperation(
  async () => {
    const { data } = await supabase.from('store_settings').select('*').eq('key', 'voucher_settings').single();
    if (data && data.value) {
      localStorage.setItem('kukooo_voucher_settings', JSON.stringify(data.value));
      return data.value;
    }
    return INITIAL_VOUCHER_SETTINGS;
  },
  async () => {
    const local = localStorage.getItem('kukooo_voucher_settings');
    if (local) return JSON.parse(local);
    localStorage.setItem('kukooo_voucher_settings', JSON.stringify(INITIAL_VOUCHER_SETTINGS));
    return INITIAL_VOUCHER_SETTINGS;
  }
);

export const saveVoucherSettings = async (settings) => {
  localStorage.setItem('kukooo_voucher_settings', JSON.stringify(settings));

  return runDbOperation(
    async () => {
      await supabase.from('store_settings').upsert({ key: 'voucher_settings', value: settings });
    },
    async () => {}
  );
};
