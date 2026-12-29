import { supabase } from "../supabase-config.js";

/* =================================
   GLOBAL VARIABLES
================================= */

const authPage = document.getElementById("authPage");
const adminApp = document.getElementById("adminApp");

const loginForm = document.getElementById("loginForm");
const loginButton = document.getElementById("loginButton");
const loginMessage = document.getElementById("message");

const passwordInput = document.getElementById("password");
const togglePassword = document.getElementById("togglePassword");

const logoutButton = document.getElementById("logoutButton");
const sidebarEmail = document.getElementById("sidebarEmail");

const productForm = document.getElementById("productForm");
const productFormCard = document.getElementById("productFormCard");
const productMessage = document.getElementById("productMessage");

const imageInput = document.getElementById("productImages");
const imagePreview = document.getElementById("imagePreview");
const imageMessage = document.getElementById("imageMessage");

const BUCKET_NAME = "product-images";
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

let currentUser = null;
let products = [];
let orders = [];
let saleCart = [];
let lastReceipt = null;
let newImages = [];
let existingImages = [];
let removedImages = [];
let primaryImageKey = null;

/* =================================
   GENERAL HELPERS
================================= */

function formatMoney(amount) {
  return new Intl.NumberFormat("en-GH", {
    style: "currency",
    currency: "GHS"
  }).format(Number(amount) || 0);
}

function showLoginMessage(text, type = "") {
  loginMessage.textContent = text;
  loginMessage.className = `message ${type}`;
}

function showProductMessage(text, type = "") {
  productMessage.textContent = text;
  productMessage.className = `message ${type}`;
}

function showImageMessage(text, type = "") {
  imageMessage.textContent = text;
  imageMessage.className = `message ${type}`;
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

function createSlug(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/* =================================
   AUTHENTICATION
================================= */

async function verifyAdmin(user) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, role")
    .eq("id", user.id)
    .maybeSingle();

  if (error) throw error;

  if (!data || data.role !== "admin") {
    throw new Error("Administrator access denied.");
  }

  return true;
}

loginForm.addEventListener("submit", async event => {
  event.preventDefault();

  const email = document.getElementById("email").value.trim();
  const password = passwordInput.value;

  loginButton.disabled = true;
  loginButton.textContent = "Signing in...";
  showLoginMessage("");

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    await verifyAdmin(data.user);

    currentUser = data.user;

    authPage.classList.add("hidden");
    adminApp.classList.remove("hidden");

    sidebarEmail.textContent = data.user.email;

    await loadDashboard();

  } catch (error) {
    console.error("Login error:", error);

    await supabase.auth.signOut();

    showLoginMessage(
      error.message || "Unable to sign in.",
      "error"
    );

  } finally {
    loginButton.disabled = false;
    loginButton.textContent = "Sign in to dashboard";
  }
});

togglePassword.addEventListener("click", () => {
  const isPassword = passwordInput.type === "password";

  passwordInput.type = isPassword ? "text" : "password";
  togglePassword.textContent = isPassword ? "Hide" : "Show";
});

logoutButton.addEventListener("click", async () => {
  await supabase.auth.signOut();

  currentUser = null;

  adminApp.classList.add("hidden");
  authPage.classList.remove("hidden");

  loginForm.reset();
  showLoginMessage("");
});

/* =================================
   NAVIGATION
================================= */

const pageTitles = {
  overview: "Overview",
  products: "Products",
  orders: "Orders",
  sales: "Sales & Receipts"
};

document.querySelectorAll(".nav-item").forEach(button => {
  button.addEventListener("click", () => {
    showPage(button.dataset.page);
  });
});document.querySelectorAll("[data-page]").forEach(button => {
  if (button.classList.contains("nav-item")) return;

  button.addEventListener("click", () => {
    showPage(button.dataset.page);
  });
});

async function showPage(page) {
  document.querySelectorAll(".page-section").forEach(section => {
    section.classList.add("hidden");
  });

  const selectedPage = document.getElementById(`${page}Page`);

  if (!selectedPage) return;

  selectedPage.classList.remove("hidden");

  document.querySelectorAll(".nav-item").forEach(button => {
    button.classList.toggle("active", button.dataset.page === page);
  });

  document.getElementById("pageTitle").textContent =
    pageTitles[page] || "Dashboard";

  if (page === "overview") {
    await loadDashboard();
  }

  if (page === "products") {
    await loadProducts();
  }

  if (page === "orders") {
    await loadOrders();
  }

  if (page === "sales") {
    await loadProducts();
    await loadSales();
  }
}

/* =================================
   DASHBOARD
================================= */

async function loadDashboard() {
  await Promise.all([
    loadProducts(),
    loadOrders()
  ]);

  updateDashboardStats();
  renderRecentOrders();
}

function updateDashboardStats() {
  document.getElementById("totalProducts").textContent =
    products.length;

  document.getElementById("totalOrders").textContent =
    orders.length;

  const onlineRevenue = orders.reduce((total, order) => {
    if (String(order.payment_status).toLowerCase() === "paid") {
      return total + Number(order.total_amount || 0);
    }
    return total;
  }, 0);

  const shopRevenue = dashboardSales.reduce(
    (total, sale) => total + Number(sale.amount_paid || 0),
    0
  );

  document.getElementById("totalRevenue").textContent =
    formatMoney(onlineRevenue + shopRevenue);

  const start = new Date();
  start.setHours(0, 0, 0, 0);

  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const onlineToday = orders
    .filter(order => {
      const date = new Date(order.created_at);
      return String(order.payment_status).toLowerCase() === "paid" &&
        date >= start && date < end;
    })
    .reduce((total, order) => total + Number(order.total_amount || 0), 0);

  const shopToday = dashboardSales
    .filter(sale => {
      const date = new Date(sale.created_at);
      return date >= start && date < end;
    })
    .reduce((total, sale) => total + Number(sale.amount_paid || 0), 0);

  document.getElementById("todaySales").textContent =
    formatMoney(onlineToday + shopToday);

  document.getElementById("lowStock").textContent =
    products.filter(product => Number(product.stock_quantity) <= 5).length;
}

/* =================================
   PRODUCTS
================================= */

async function loadProducts() {
  const table = document.getElementById("productsTable");

  if (table) {
    table.innerHTML = `<tr><td colspan="7">Loading products...</td></tr>`;
  }

  try {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    products = data || [];

    renderProducts();
    updateDashboardStats();
    renderSalesProductOptions();

  } catch (error) {
    console.error("Product loading error:", error);

    if (table) {
      table.innerHTML = `
        <tr><td colspan="7">
          Unable to load products: ${escapeHTML(error.message)}
        </td></tr>
      `;
    }
  }
}

function renderProducts() {
  const table = document.getElementById("productsTable");
  if (!table) return;

  if (!products.length) {
    table.innerHTML = `<tr><td colspan="7">No products found.</td></tr>`;
    return;
  }

  table.innerHTML = products.map(product => `
    <tr>
      <td>${escapeHTML(product.name)}</td>
      <td>${escapeHTML(product.brand || "—")}</td>
      <td>${escapeHTML(product.category || "—")}</td>
      <td>${formatMoney(product.price)}</td>
      <td>${Number(product.stock_quantity || 0)}</td>
      <td>
        <span class="status ${product.is_active ? "" : "inactive"}">
          ${product.is_active ? "Active" : "Inactive"}
        </span>
      </td>
      <td>
        <button class="action-button edit-button"
          data-edit-product="${escapeHTML(product.id)}">Edit</button>
        <button class="action-button delete-button"
          data-delete-product="${escapeHTML(product.id)}">Delete</button>
      </td>
    </tr>
  `).join("");
}

/* =================================
   PRODUCT FORM
================================= */

const showProductFormButton = document.getElementById("showProductForm");
const cancelProductFormButton = document.getElementById("cancelProductForm");showProductFormButton.addEventListener("click", () => {
  resetProductForm();
  productFormCard.classList.remove("hidden");
  productFormCard.scrollIntoView({ behavior: "smooth" });
});

cancelProductFormButton.addEventListener("click", () => {
  productFormCard.classList.add("hidden");
  resetProductForm();
});

function resetProductForm() {
  newImages.forEach(image => URL.revokeObjectURL(image.previewUrl));

  productForm.reset();

  document.getElementById("productId").value = "";
  document.getElementById("productActive").checked = true;
  document.getElementById("productFormTitle").textContent = "Add new product";
  document.getElementById("saveProductButton").textContent = "Save product";

  newImages = [];
  existingImages = [];
  removedImages = [];
  primaryImageKey = null;

  imageInput.value = "";
  imagePreview.innerHTML = "";

  showProductMessage("");
  showImageMessage("");
}

/* =================================
   IMAGE MANAGEMENT
================================= */

function getImageKey(image) {
  return image.id ? String(image.id) : image.localKey;
}

function renderImagePreviews() {
  const allImages = [...existingImages, ...newImages];

  if (!allImages.length) {
    imagePreview.innerHTML = "";
    return;
  }

  imagePreview.innerHTML = allImages.map(image => {
    const key = getImageKey(image);
    const isPrimary = primaryImageKey === key;

    return `
      <div class="image-preview-card">
        <img src="${escapeHTML(image.previewUrl)}" alt="Product photograph">

        ${isPrimary ? `
          <span class="primary-image-label">Main image</span>
        ` : ""}

        <div class="image-preview-actions">
          <button type="button" class="outline-button"
            data-primary-image="${escapeHTML(key)}">
            ${isPrimary ? "Main image" : "Set as main"}
          </button>

          <button type="button" class="delete-button"
            data-remove-image="${escapeHTML(key)}">
            Remove
          </button>
        </div>
      </div>
    `;
  }).join("");
}

imageInput.addEventListener("change", event => {
  const selectedFiles = Array.from(event.target.files || []);

  for (const file of selectedFiles) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      showImageMessage(`${file.name} is not a supported image format.`, "error");
      continue;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      showImageMessage(`${file.name} exceeds the 5 MB limit.`, "error");
      continue;
    }

    const duplicate = newImages.some(image =>
      image.file.name === file.name && image.file.size === file.size
    );

    if (duplicate) continue;

    const image = {
      localKey: `new-${crypto.randomUUID()}`,
      file,
      previewUrl: URL.createObjectURL(file)
    };

    newImages.push(image);

    if (!primaryImageKey) {
      primaryImageKey = image.localKey;
    }
  }

  renderImagePreviews();

  if (selectedFiles.length) {
    showImageMessage(
      `${newImages.length + existingImages.length} picture(s) selected.`,
      "success"
    );
  }

  imageInput.value = "";
});

imagePreview.addEventListener("click", event => {
  const primaryButton = event.target.closest("[data-primary-image]");
  const removeButton = event.target.closest("[data-remove-image]");

  if (primaryButton) {
    primaryImageKey = primaryButton.dataset.primaryImage;
    renderImagePreviews();
  }

  if (!removeButton) return;

  const key = removeButton.dataset.removeImage;
  const newImage = newImages.find(image => image.localKey === key);

  if (newImage) {
    URL.revokeObjectURL(newImage.previewUrl);
    newImages = newImages.filter(image => image.localKey !== key);
  }

  const existingImage = existingImages.find(image =>
    String(image.id) === key
  );

  if (existingImage) {
    removedImages.push(existingImage);
    existingImages = existingImages.filter(image =>
      String(image.id) !== key
    );
  }

  if (primaryImageKey === key) {
    const remaining = [...existingImages, ...newImages];
    primaryImageKey = remaining.length ? getImageKey(remaining[0]) : null;
  }

  renderImagePreviews();
  showImageMessage("Picture removed from selection.", "success");
});

/* =================================
   LOAD EXISTING PRODUCT IMAGES
================================= */

async function loadProductImages(productId) {
  const { data, error } = await supabase
    .from("product_images")
    .select("*")
    .eq("product_id", productId)
    .order("display_order", { ascending: true });

  if (error) throw error;

  existingImages = await Promise.all((data || []).map(async image => {
    const { data: signedData, error: signedError } =
      await supabase.storage
        .from(BUCKET_NAME)
        .createSignedUrl(image.image_url, 3600);

    if (signedError) throw signedError;

    return {
      ...image,
      previewUrl: signedData.signedUrl    };
  }));

  const primary = existingImages.find(image => image.is_primary);

  primaryImageKey = primary
    ? String(primary.id)
    : existingImages.length
      ? String(existingImages[0].id)
      : null;

  renderImagePreviews();
}

/* =================================
   UPLOAD NEW IMAGES
================================= */

async function uploadProductImages(productId) {
  const allImages = [...existingImages, ...newImages];

  if (!allImages.length) {
    throw new Error("Please upload at least one product picture.");
  }

  const uploadedPaths = [];
  const insertedRecords = [];

  try {
    for (const [index, image] of newImages.entries()) {
      showImageMessage(
        `Uploading picture ${index + 1} of ${newImages.length}...`
      );

      const safeName = image.file.name
        .toLowerCase()
        .replace(/[^a-z0-9.-]/g, "-");

      const filePath = `${productId}/${crypto.randomUUID()}-${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from(BUCKET_NAME)
        .upload(filePath, image.file, {
          cacheControl: "3600",
          upsert: false,
          contentType: image.file.type
        });

      if (uploadError) throw uploadError;

      uploadedPaths.push(filePath);

      const { data: record, error } = await supabase
        .from("product_images")
        .insert({
          product_id: productId,
          image_url: filePath,
          is_primary: primaryImageKey === image.localKey,
          display_order: allImages.indexOf(image)
        })
        .select()
        .single();

      if (error) throw error;

      insertedRecords.push(record);
    }

    for (const [index, image] of existingImages.entries()) {
      const { error } = await supabase
        .from("product_images")
        .update({
          is_primary: primaryImageKey === String(image.id),
          display_order: index
        })
        .eq("id", image.id);

      if (error) throw error;
    }

    for (const image of removedImages) {
      const { error } = await supabase
        .from("product_images")
        .delete()
        .eq("id", image.id);

      if (error) throw error;

      const { error: storageError } = await supabase.storage
        .from(BUCKET_NAME)
        .remove([image.image_url]);

      if (storageError) throw storageError;
    }

    showImageMessage("Product photographs saved successfully.", "success");

  } catch (error) {
    if (uploadedPaths.length) {
      await supabase.storage.from(BUCKET_NAME).remove(uploadedPaths);
    }

    if (insertedRecords.length) {
      await supabase.from("product_images")
        .delete()
        .in("id", insertedRecords.map(record => record.id));
    }

    throw error;
  }
}

/* =================================
   SAVE PRODUCT
================================= */

productForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentUser) {
    showProductMessage("Please sign in again.", "error");
    return;
  }

  const id = document.getElementById("productId").value;
  const name = document.getElementById("productName").value.trim();

  const productData = {
    name,
    slug: createSlug(name),
    brand: document.getElementById("productBrand").value,
    category: document.getElementById("productCategory").value,
    price: Number(document.getElementById("productPrice").value),

    compare_at_price:
      document.getElementById("productComparePrice").value === ""
        ? null
        : Number(document.getElementById("productComparePrice").value),

    stock_quantity: Number(document.getElementById("productStock").value),
    description: document.getElementById("productDescription").value.trim(),
    is_active: document.getElementById("productActive").checked
  };

  if (
    !name ||
    !Number.isFinite(productData.price) ||
    productData.price < 0 ||
    !Number.isInteger(productData.stock_quantity) ||
    productData.stock_quantity < 0
  ) {
    showProductMessage("Please enter valid product details.", "error");
    return;
  }

  if (!existingImages.length && !newImages.length) {
    showProductMessage("Please upload at least one product picture.", "error");
    return;
  }

  const saveButton = document.getElementById("saveProductButton");

  saveButton.disabled = true;
  saveButton.textContent = "Saving...";

  try {
    let productId = id;

    if (id) {
      const { error } = await supabase
        .from("products")
        .update(productData)
        .eq("id", id);

      if (error) throw error;

    } else {
      const { data, error } = await supabase
        .from("products")
        .insert(productData)
        .select("id")
        .single();

      if (error) throw error;      productId = data.id;
    }

    await uploadProductImages(productId);

    showProductMessage(
      id
        ? "Product and pictures updated successfully."
        : "Product and pictures added successfully.",
      "success"
    );

    productFormCard.classList.add("hidden");
    resetProductForm();

    await loadProducts();

  } catch (error) {
    console.error("Product save error:", error);
    showProductMessage(error.message, "error");

  } finally {
    saveButton.disabled = false;
    saveButton.textContent = id ? "Update product" : "Save product";
  }
});

/* =================================
   EDIT AND DELETE PRODUCTS
================================= */

document.getElementById("productsTable").addEventListener("click", async event => {
  const editButton = event.target.closest("[data-edit-product]");
  const deleteButton = event.target.closest("[data-delete-product]");

  if (editButton) {
    const product = products.find(item =>
      item.id === editButton.dataset.editProduct
    );

    if (!product) return;

    resetProductForm();

    document.getElementById("productId").value = product.id;
    document.getElementById("productName").value = product.name || "";
    document.getElementById("productBrand").value = product.brand || "";
    document.getElementById("productCategory").value = product.category || "";
    document.getElementById("productPrice").value = product.price;

    document.getElementById("productComparePrice").value =
      product.compare_at_price ?? "";

    document.getElementById("productStock").value =
      product.stock_quantity;

    document.getElementById("productDescription").value =
      product.description || "";

    document.getElementById("productActive").checked =
      product.is_active;

    document.getElementById("productFormTitle").textContent = "Edit product";
    document.getElementById("saveProductButton").textContent = "Update product";

    productFormCard.classList.remove("hidden");
    showImageMessage("Loading existing pictures...");

    try {
      await loadProductImages(product.id);
      showImageMessage("Existing pictures loaded.", "success");
    } catch (error) {
      console.error(error);
      showImageMessage(error.message, "error");
    }

    productFormCard.scrollIntoView({ behavior: "smooth" });
  }

  if (deleteButton) {
    const id = deleteButton.dataset.deleteProduct;

    if (!confirm("Are you sure you want to delete this product and its pictures?")) {
      return;
    }

    try {
      const { data: images, error: imageError } = await supabase
        .from("product_images")
        .select("id, image_url")
        .eq("product_id", id);

      if (imageError) throw imageError;

      const imageIds = (images || []).map(image => image.id);
      const imagePaths = (images || []).map(image => image.image_url);

      if (imageIds.length) {
        const { error } = await supabase
          .from("product_images")
          .delete()
          .in("id", imageIds);

        if (error) throw error;
      }

      const { error: productError } = await supabase
        .from("products")
        .delete()
        .eq("id", id);

      if (productError) throw productError;

      if (imagePaths.length) {
        const { error } = await supabase.storage
          .from(BUCKET_NAME)
          .remove(imagePaths);

        if (error) console.error("Image cleanup warning:", error);
      }

      await loadProducts();

    } catch (error) {
      console.error(error);
      alert(error.message);
    }
  }
});

/* =================================
   ONLINE ORDERS
================================= */

let dashboardSales = [];

async function loadOrders() {
  const table = document.getElementById("ordersTable");

  table.innerHTML = `<tr><td colspan="7">Loading orders...</td></tr>`;

  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Orders loading error:", error);

    table.innerHTML = `
      <tr><td colspan="7">
        Unable to load orders: ${escapeHTML(error.message)}
      </td></tr>
    `;

    orders = [];
    return;
  }

  orders = data || [];

  renderOrders();
  renderRecentOrders();

  await loadDashboardSales();
  updateDashboardStats();
  renderRecentShopSales();
}

function renderOrders() {
  const table = document.getElementById("ordersTable");
  if (!table) return;

  if (!orders.length) {
    table.innerHTML = `<tr><td colspan="7">No customer orders yet.</td></tr>`;
    return;
  }

  table.innerHTML = orders.map(order => `
    <tr>
      <td>${escapeHTML(order.customer_name || "—")}</td>
      <td>${escapeHTML(order.customer_phone || "—")}</td>
      <td>${escapeHTML(order.fulfilment_method || "—")}</td>
      <td>${formatMoney(order.total_amount)}</td>
      <td>${escapeHTML(order.payment_status || "—")}</td>      <td>${escapeHTML(order.order_status || "—")}</td>
      <td>${order.created_at
        ? new Date(order.created_at).toLocaleDateString("en-GH")
        : "—"}</td>
    </tr>
  `).join("");
}

function renderRecentOrders() {
  const table = document.getElementById("recentOrders");
  if (!table) return;

  if (!orders.length) {
    table.innerHTML = `<tr><td colspan="4">No orders received yet.</td></tr>`;
    return;
  }

  table.innerHTML = orders.slice(0, 5).map(order => `
    <tr>
      <td>${escapeHTML(order.customer_name || "—")}</td>
      <td>${formatMoney(order.total_amount)}</td>
      <td>${escapeHTML(order.order_status || "—")}</td>
      <td>${escapeHTML(order.payment_status || "—")}</td>
    </tr>
  `).join("");
}

/* =================================
   PHYSICAL SHOP SALES
================================= */

async function loadDashboardSales() {
  const { data, error } = await supabase
    .from("sales")
    .select("id, receipt_number, customer_name, total_amount, amount_paid, balance_due, created_at, sale_channel")
    .eq("sale_channel", "in_store")
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) {
    console.error("Shop sales loading error:", error);
    dashboardSales = [];

    const table = document.getElementById("recentShopSales");
    if (table) {
      table.innerHTML = `
        <tr><td colspan="5">
          Unable to load sales: ${escapeHTML(error.message)}
        </td></tr>
      `;
    }

    return;
  }

  dashboardSales = data || [];
}

function renderRecentShopSales() {
  const table = document.getElementById("recentShopSales");
  if (!table) return;

  if (!dashboardSales.length) {
    table.innerHTML = `
      <tr><td colspan="5">No physical shop sales recorded yet.</td></tr>
    `;
    return;
  }

  table.innerHTML = dashboardSales.slice(0, 5).map(sale => `
    <tr>
      <td>${escapeHTML(sale.receipt_number || "—")}</td>
      <td>${escapeHTML(sale.customer_name || "Walk-in customer")}</td>
      <td>${formatMoney(sale.total_amount)}</td>
      <td>${formatMoney(sale.amount_paid)}</td>
      <td>
        <button type="button" class="action-button"
          data-dashboard-receipt="${escapeHTML(sale.id)}">
          View receipt
        </button>
      </td>
    </tr>
  `).join("");
}

/* =================================
   SALES & RECEIPTS
================================= */

const salesProductSelect = document.getElementById("salesProductSelect");
const salesCartBody = document.getElementById("salesCartBody");
const salesMessage = document.getElementById("salesMessage");
const saleForm = document.getElementById("saleForm");

function saleMoney(value) {
  return formatMoney(Number(value) || 0);
}

function getSaleTotals() {
  const subtotal = saleCart.reduce(
    (sum, item) => sum + item.quantity * item.unit_price,
    0
  );

  const discount = Math.max(
    0,
    Number(document.getElementById("saleDiscount").value) || 0
  );

  const total = Math.max(0, subtotal - discount);

  const paid = Math.max(
    0,
    Number(document.getElementById("saleAmountPaid").value) || 0
  );

  return {
    subtotal,
    discount,
    total,
    paid,
    balance: Math.max(0, total - paid)
  };
}

function showSalesMessage(message, type = "") {
  salesMessage.textContent = message;
  salesMessage.className = `message ${type}`;
}

function renderSalesProductOptions() {
  const availableProducts = products.filter(product =>
    product.is_active !== false &&
    Number(product.stock_quantity) > 0
  );

  salesProductSelect.innerHTML = `
    <option value="">
      ${availableProducts.length
        ? "Select a product"
        : "No active products with stock available"}
    </option>

    ${availableProducts.map(product => `
      <option value="${escapeHTML(product.id)}">
        ${escapeHTML(product.name)} — ${saleMoney(product.price)}
        (Stock: ${Number(product.stock_quantity)})
      </option>
    `).join("")}
  `;
}

function renderSaleCart() {
  if (!saleCart.length) {
    salesCartBody.innerHTML = `
      <tr><td colspan="5">No products added to this sale.</td></tr>
    `;
  } else {
    salesCartBody.innerHTML = saleCart.map((item, index) => `
      <tr>
        <td>
          <strong>${escapeHTML(item.name)}</strong>
          <small class="sale-stock-note">Available: ${item.stock_quantity}</small>
        </td>
        <td>
          <input class="sale-qty-input" type="number"
            min="1" max="${item.stock_quantity}" step="1"
            value="${item.quantity}" data-sale-qty="${index}">
        </td>
        <td>
          <input class="sale-price-input" type="number"
            min="0" step="0.01"
            value="${item.unit_price}" data-sale-price="${index}">
        </td>
        <td>${saleMoney(item.quantity * item.unit_price)}</td>
        <td>
          <button type="button" class="delete-button"
            data-sale-remove="${index}">Remove</button>
        </td>
      </tr>
    `).join("");
  }

  const totals = getSaleTotals();  document.getElementById("saleSubtotal").textContent =
    saleMoney(totals.subtotal);

  document.getElementById("saleTotal").textContent =
    saleMoney(totals.total);

  document.getElementById("saleBalance").textContent =
    saleMoney(totals.balance);
}

async function loadSales() {
  renderSalesProductOptions();
  renderSaleCart();

  const body = document.getElementById("salesHistoryBody");

  body.innerHTML = `<tr><td colspan="6">Loading sales...</td></tr>`;

  const { data, error } = await supabase
    .from("sales")
    .select("id, receipt_number, customer_name, total_amount, amount_paid, balance_due, created_at, sale_status, sale_channel")
    .eq("sale_channel", "in_store")
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) {
    body.innerHTML = `
      <tr><td colspan="6">
        Unable to load sales: ${escapeHTML(error.message)}
      </td></tr>
    `;
    return;
  }

  const rows = data || [];

  body.innerHTML = rows.length ? rows.map(sale => `
    <tr>
      <td>${escapeHTML(sale.receipt_number || "—")}</td>
      <td>${escapeHTML(sale.customer_name || "—")}</td>
      <td>${saleMoney(sale.total_amount)}</td>
      <td>${saleMoney(sale.amount_paid)}</td>
      <td>${saleMoney(sale.balance_due)}</td>
      <td>
        <button type="button" class="action-button"
          data-receipt="${escapeHTML(sale.id)}">
          View receipt
        </button>
      </td>
    </tr>
  `).join("") : `
    <tr><td colspan="6">No shop sales recorded yet.</td></tr>
  `;
}

/* =================================
   ADD PRODUCT TO SALE
================================= */

document.getElementById("addSaleProduct").addEventListener("click", () => {
  const id = salesProductSelect.value;
  const product = products.find(item => item.id === id);

  if (!product) {
    showSalesMessage("Choose a product first.", "error");
    return;
  }

  const existing = saleCart.find(item => item.product_id === id);

  if (existing) {
    if (existing.quantity >= Number(product.stock_quantity)) {
      showSalesMessage("You cannot add more than the available stock.", "error");
      return;
    }

    existing.quantity += 1;

  } else {
    saleCart.push({
      product_id: product.id,
      name: product.name,
      quantity: 1,
      unit_price: Number(product.price),
      stock_quantity: Number(product.stock_quantity)
    });
  }

  showSalesMessage("");
  renderSaleCart();
});

/* =================================
   CHANGE QUANTITY AND PRICE
================================= */

salesCartBody.addEventListener("change", event => {
  const qtyIndex = event.target.dataset.saleQty;
  const priceIndex = event.target.dataset.salePrice;

  if (qtyIndex !== undefined) {
    const item = saleCart[Number(qtyIndex)];
    const quantity = Number(event.target.value);

    if (
      !item ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > item.stock_quantity
    ) {
      if (item) event.target.value = item.quantity;

      showSalesMessage(
        "Please enter a valid quantity within available stock.",
        "error"
      );
      return;
    }

    item.quantity = quantity;
  }

  if (priceIndex !== undefined) {
    const item = saleCart[Number(priceIndex)];
    const price = Number(event.target.value);

    if (!item || !Number.isFinite(price) || price < 0) {
      if (item) event.target.value = item.unit_price;
      showSalesMessage("Enter a valid selling price.", "error");
      return;
    }

    item.unit_price = price;
  }

  renderSaleCart();
});

/* =================================
   REMOVE PRODUCT FROM SALE
================================= */

salesCartBody.addEventListener("click", event => {
  const button = event.target.closest("[data-sale-remove]");

  if (!button) return;

  saleCart.splice(Number(button.dataset.saleRemove), 1);
  renderSaleCart();
});

/* =================================
   UPDATE SALE TOTALS
================================= */

["saleDiscount", "saleAmountPaid"].forEach(id => {
  document.getElementById(id).addEventListener("input", renderSaleCart);
});

/* =================================
   COMPLETE SALE
================================= */

saleForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentUser) {
    showSalesMessage("Please sign in again.", "error");
    return;
  }

  if (!saleCart.length) {
    showSalesMessage("Add at least one product to the sale.", "error");
    return;
  }

  const aggregate = new Map();

  for (const item of saleCart) {
    const previous = aggregate.get(item.product_id);

    if (previous) {
      if (previous.unit_price !== item.unit_price) {
        showSalesMessage(
          "A product has conflicting prices. Remove it and add it once.",          "error"
        );
        return;
      }

      previous.quantity += item.quantity;

    } else {
      aggregate.set(item.product_id, {
        product_id: item.product_id,
        quantity: item.quantity,
        unit_price: item.unit_price
      });
    }
  }

  const totals = getSaleTotals();

  if (totals.discount > totals.subtotal) {
    showSalesMessage("Discount cannot exceed the subtotal.", "error");
    return;
  }

  if (totals.paid > totals.total) {
    showSalesMessage("Amount paid cannot exceed the sale total.", "error");
    return;
  }

  const saveButton = document.getElementById("completeSaleButton");

  saveButton.disabled = true;
  saveButton.textContent = "Saving sale...";

  try {
    const { data, error } = await supabase.rpc("create_dlshop_sale", {
      p_customer_name:
        document.getElementById("saleCustomerName").value.trim() ||
        "Walk-in customer",

      p_customer_phone:
        document.getElementById("saleCustomerPhone").value.trim() || null,

      p_customer_id: null,
      p_items: Array.from(aggregate.values()),
      p_amount_paid: totals.paid,

      p_payment_method:
        document.getElementById("salePaymentMethod").value,

      p_discount: totals.discount,

      p_notes:
        document.getElementById("saleNotes").value.trim() || null,

      p_sale_channel: "in_store"
    });

    if (error) throw error;

    // The database function returns the sale UUID directly.
    const saleId = Array.isArray(data) ? data[0] : data;

    if (!saleId || typeof saleId !== "string") {
      throw new Error("The sale was saved but no valid receipt ID was returned.");
    }

    saleCart = [];
    saleForm.reset();

    renderSaleCart();

    showSalesMessage(
      "Sale recorded and stock updated successfully.",
      "success"
    );

    await loadProducts();
    await loadSales();
    await loadDashboardSales();
    updateDashboardStats();
    renderRecentShopSales();

    await viewReceipt(saleId);

  } catch (error) {
    console.error("Sale save error:", {
      message: error.message,
      details: error.details,
      hint: error.hint,
      code: error.code
    });

    showSalesMessage(
      error.message || "Unable to save this sale.",
      "error"
    );

  } finally {
    saveButton.disabled = false;
    saveButton.textContent = "Complete Sale";
  }
});

/* =================================
   RECEIPTS
================================= */

async function viewReceipt(saleId) {
  const modal = document.getElementById("receiptModal");
  const content = document.getElementById("receiptContent");

  if (!modal || !content) {
    console.error("Receipt modal elements are missing.");
    return;
  }

  modal.classList.remove("hidden");
  modal.classList.add("active");
  content.innerHTML = `<p>Loading receipt...</p>`;

  try {
    const [
      { data: sale, error: saleError },
      { data: items, error: itemsError },
      { data: payments, error: paymentsError }
    ] = await Promise.all([
      supabase.from("sales")
        .select("*")
        .eq("id", saleId)
        .single(),

      supabase.from("sale_items")
        .select("*")
        .eq("sale_id", saleId),

      supabase.from("sale_payments")
        .select("*")
        .eq("sale_id", saleId)
    ]);

    const receiptError = saleError || itemsError || paymentsError;

    if (receiptError) throw receiptError;

    lastReceipt = {
      sale,
      items: items || [],
      payments: payments || []
    };

    const receiptItems = items || [];
    const receiptPayments = payments || [];

    content.innerHTML = `
      <div class="receipt-paper">

        <div class="receipt-brand" style="text-align:center; margin:0 auto 22px;">

          <!-- ORIGINAL DL SHOP SVG LOGO -->
          <svg
            class="receipt-logo"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 1000 230"
            role="img"
            aria-label="DL SHOP Digital Cameras and Lenses"
            style="display:block;width:100%;max-width:560px;height:auto;margin:0 auto 14px;"
          >
            <defs>
              <linearGradient id="dlReceiptGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#f4d47b"/>
                <stop offset="52%" stop-color="#c99a32"/>
                <stop offset="100%" stop-color="#a97818"/>
              </linearGradient>
            </defs>

            <g transform="translate(38 45)" fill="none"
              stroke-linecap="round" stroke-linejoin="round">

              <path d="M18 45h38l15-18h67l15 18h38a13 13 0 0 1 13 13v76a13 13 0 0 1-13 13H18a13 13 0 0 1-13-13V58a13 13 0 0 1 13-13Z"
                stroke="#142b4a" stroke-width="11"/>

              <circle cx="105" cy="96" r="35"
                stroke="#142b4a" stroke-width="11"/>

              <circle cx="105" cy="96" r="22"                stroke="url(#dlReceiptGold)" stroke-width="9"/>

              <path d="M28 62h23"
                stroke="url(#dlReceiptGold)" stroke-width="9"/>

              <path d="M153 26l17-17"
                stroke="url(#dlReceiptGold)" stroke-width="9"/>
            </g>

            <text x="270" y="130"
              font-family="Arial, Helvetica, sans-serif"
              font-size="100"
              font-weight="800"
              font-style="italic"
              letter-spacing="-5">
              <tspan fill="#142b4a">DL</tspan><tspan fill="#c99a32">Shop</tspan>
            </text>

            <path d="M270 151H940"
              stroke="#c99a32" stroke-width="4"/>

            <text x="274" y="190"
              font-family="Arial, Helvetica, sans-serif"
              font-size="27"
              font-weight="700"
              letter-spacing="3"
              fill="#142b4a">
              DIGITAL CAMERAS &amp; LENSES
            </text>

            <text x="274" y="220"
              font-family="Arial, Helvetica, sans-serif"
              font-size="20"
              font-weight="600"
              letter-spacing="2"
              fill="#555">
              CAPTURE <tspan fill="#c99a32">•</tspan>
              CREATE <tspan fill="#c99a32">•</tspan> INSPIRE
            </text>
          </svg>

          <p>Adenta, Accra, Ghana</p>
          <p>Thank you for shopping with us!</p>
        </div>

        <div class="receipt-divider"></div>

        <div class="receipt-meta">
          <div>
            <span>Receipt No.</span>
            <strong>${escapeHTML(sale.receipt_number || "—")}</strong>
          </div>

          <div>
            <span>Date</span>
            <strong>${new Date(sale.created_at).toLocaleString("en-GH")}</strong>
          </div>

          <div>
            <span>Customer</span>
            <strong>${escapeHTML(sale.customer_name || "Walk-in customer")}</strong>
          </div>

          <div>
            <span>Phone</span>
            <strong>${escapeHTML(sale.customer_phone || "—")}</strong>
          </div>
        </div>

        <div class="receipt-divider"></div>

        <table class="receipt-items">
          <thead>
            <tr>
              <th>Item</th>
              <th>Qty</th>
              <th>Price</th>
              <th>Total</th>
            </tr>
          </thead>

          <tbody>
            ${receiptItems.map(item => `
              <tr>
                <td>${escapeHTML(item.product_name || item.name || "Product")}</td>
                <td>${Number(item.quantity || 0)}</td>
                <td>${saleMoney(item.unit_price)}</td>
                <td>${saleMoney(item.line_total ?? (Number(item.quantity || 0) * Number(item.unit_price || 0)))}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>

        <div class="receipt-divider"></div>

        <div class="receipt-totals">
          <div>
            <span>Subtotal</span>
            <strong>${saleMoney(sale.subtotal)}</strong>
          </div>

          <div>
            <span>Discount</span>
            <strong>${saleMoney(sale.discount ?? sale.discount_amount)}</strong>
          </div>

          <div class="receipt-grand-total">
            <span>Total</span>
            <strong>${saleMoney(sale.total_amount)}</strong>
          </div>

          <div>
            <span>Amount Paid</span>
            <strong>${saleMoney(sale.amount_paid)}</strong>
          </div>

          <div>
            <span>Balance Due</span>
            <strong>${saleMoney(sale.balance_due)}</strong>
          </div>
        </div>

        <div class="receipt-divider"></div>

        <div class="receipt-payment">
          <strong>Payment Details</strong>

          ${receiptPayments.length
            ? receiptPayments.map(payment => `
                <p>
                  ${escapeHTML(payment.payment_method || "Payment")}:
                  ${saleMoney(payment.amount)}
                </p>
              `).join("")
            : `<p>No payment recorded.</p>`}
        </div>

        ${sale.notes ? `
          <div class="receipt-notes">
            <strong>Notes</strong>
            <p>${escapeHTML(sale.notes)}</p>
          </div>
        ` : ""}

        <div class="receipt-footer">
          <h3>Thank You!</h3>
          <p>We appreciate your business.</p>
          <p>DL SHOP — Adenta, Accra</p>
          <strong>CAPTURE • CREATE • INSPIRE</strong>
        </div>

      </div>
    `;

  } catch (error) {
    console.error("Receipt loading error:", error);

    content.innerHTML = `
      <p class="error-message">
        Unable to load receipt: ${escapeHTML(error.message)}
      </p>
    `;
  }
}

/* =================================
   OPEN RECEIPTS
================================= */

document.addEventListener("click", event => {
  const button = event.target.closest(
    "[data-receipt], [data-dashboard-receipt]"
  );

  if (!button) return;

  const saleId =
    button.dataset.receipt ||
    button.dataset.dashboardReceipt;

  if (saleId) {
    viewReceipt(saleId);
  }
});/* =================================
   CLOSE RECEIPT
================================= */

document.getElementById("closeReceipt").addEventListener("click", () => {
  const modal = document.getElementById("receiptModal");

  modal.classList.remove("active");
  modal.classList.add("hidden");
});

document.getElementById("receiptModal").addEventListener("click", event => {
  if (event.target.id === "receiptModal") {
    event.currentTarget.classList.remove("active");
    event.currentTarget.classList.add("hidden");
  }
});

/* =================================
   SHARE RECEIPT AS A BRANDED PDF
================================= */

function getReceiptFileName() {
  const receiptNumber = lastReceipt?.sale?.receipt_number || lastReceipt?.sale?.id || "receipt";
  const safeNumber = String(receiptNumber).replace(/[^a-z0-9-_]/gi, "-");
  return `DL-SHOP-Receipt-${safeNumber}.pdf`;
}

async function createReceiptPDF() {
  const receiptElement = document.querySelector("#receiptContent .receipt-paper");

  if (!receiptElement || !lastReceipt?.sale) {
    throw new Error("Open a saved receipt before creating the PDF.");
  }

  if (typeof window.html2pdf !== "function") {
    throw new Error("The PDF tool could not load. Check your internet connection and try again.");
  }

  const options = {
    margin: [8, 8, 8, 8],
    filename: getReceiptFileName(),
    image: { type: "jpeg", quality: 0.98 },
    html2canvas: {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
      scrollY: 0
    },
    jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
    pagebreak: { mode: ["avoid-all", "css", "legacy"] }
  };

  return window.html2pdf().set(options).from(receiptElement).outputPdf("blob");
}

function downloadReceiptPDF(pdfBlob) {
  const fileUrl = URL.createObjectURL(pdfBlob);
  const downloadLink = document.createElement("a");
  downloadLink.href = fileUrl;
  downloadLink.download = getReceiptFileName();
  document.body.appendChild(downloadLink);
  downloadLink.click();
  downloadLink.remove();
  window.setTimeout(() => URL.revokeObjectURL(fileUrl), 60000);
}

const shareReceiptButton = document.getElementById("shareReceipt");

shareReceiptButton?.addEventListener("click", async () => {
  if (!lastReceipt?.sale) {
    alert("Please open a saved receipt first.");
    return;
  }

  const originalText = shareReceiptButton.textContent;
  shareReceiptButton.disabled = true;
  shareReceiptButton.textContent = "Preparing PDF...";

  try {
    const pdfBlob = await createReceiptPDF();
    const pdfFile = new File([pdfBlob], getReceiptFileName(), {
      type: "application/pdf",
      lastModified: Date.now()
    });

    let nativeShareAvailable = false;

    try {
      nativeShareAvailable =
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [pdfFile] });
    } catch (shareCheckError) {
      console.warn("File sharing check failed; using PDF download instead.", shareCheckError);
    }

    if (nativeShareAvailable) {
      try {
        await navigator.share({
          title: `DL SHOP Receipt ${lastReceipt.sale.receipt_number || ""}`.trim(),
          text: "Thank you for shopping with DL SHOP.",
          files: [pdfFile]
        });
        return;
      } catch (shareError) {
        if (shareError?.name === "AbortError") return;
        console.warn("Native sharing failed; downloading the PDF instead.", shareError);
      }
    }

    downloadReceiptPDF(pdfBlob);
    alert("Your DL SHOP receipt PDF has been downloaded. You can now attach it to WhatsApp or another app.");

  } catch (error) {
    if (error?.name !== "AbortError") {
      console.error("Receipt PDF creation error:", error);
      alert(`${error.message || "Unable to create the receipt PDF."} You can use Print receipt as a backup.`);
    }
  } finally {
    shareReceiptButton.disabled = false;
    shareReceiptButton.textContent = originalText;
  }
});

/* =================================
   PRINT RECEIPT
================================= */

document.getElementById("printReceipt").addEventListener("click", () => {
  window.print();
});

/* =================================
   EXISTING LOGIN SESSION
================================= */

async function checkExistingSession() {
  try {
    const { data, error } = await supabase.auth.getSession();

    if (error) throw error;

    if (!data.session) {
      currentUser = null;
      adminApp.classList.add("hidden");
      authPage.classList.remove("hidden");
      return;
    }

    const user = data.session.user;

    await verifyAdmin(user);

    currentUser = user;

    authPage.classList.add("hidden");
    adminApp.classList.remove("hidden");

    sidebarEmail.textContent = user.email || "";

    await loadDashboard();

  } catch (error) {
    console.error("Session check error:", error);

    await supabase.auth.signOut();

    currentUser = null;

    adminApp.classList.add("hidden");
    authPage.classList.remove("hidden");

    showLoginMessage(
      error.message || "Please sign in again.",
      "error"
    );
  }
}

checkExistingSession();