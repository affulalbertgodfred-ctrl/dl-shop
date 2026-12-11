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

async function openAdmin(user) {
  await verifyAdmin(user);

  currentUser = user;

  authPage.classList.add("hidden");
  adminApp.classList.remove("hidden");

  sidebarEmail.textContent = user.email;

  await loadDashboard();
}

loginForm.addEventListener("submit", async event => {
  event.preventDefault();

  const email = document.getElementById("email").value.trim();
  const password = passwordInput.value;

  loginButton.disabled = true;
  loginButton.textContent = "Signing in...";

  showLoginMessage("Checking your account...");

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    await openAdmin(data.user);

  } catch (error) {
    console.error(error);

    await supabase.auth.signOut();

    showLoginMessage(error.message, "error");

  } finally {
    loginButton.disabled = false;
    loginButton.textContent = "Sign in to dashboard";
  }
});

togglePassword.addEventListener("click", () => {
  const showing = passwordInput.type === "text";

  passwordInput.type = showing ? "password" : "text";
  togglePassword.textContent = showing ? "Show" : "Hide";
});

logoutButton.addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();

  if (error) {
    alert(error.message);
    return;
  }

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
  orders: "Orders"
};

function showPage(page) {
  document.querySelectorAll(".page-section").forEach(section => {
    section.classList.add("hidden");
  });

  document.getElementById(`${page}Page`).classList.remove("hidden");

  document.querySelectorAll(".nav-item").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === page
    );
  });

  document.getElementById("pageTitle").textContent =
    pageTitles[page] || "Overview";

  if (page === "products") loadProducts();
  if (page === "orders") loadOrders();
}

document.querySelectorAll("[data-page]").forEach(button => {
  button.addEventListener("click", () => {
    showPage(button.dataset.page);
  });
});


/* =================================
   DASHBOARD DATA
================================= */

async function loadDashboard() {
  await Promise.all([
    loadProducts(),
    loadOrders()
  ]);

  updateStatistics();
}

function updateStatistics() {
  document.getElementById("totalProducts").textContent =
    products.length;

  document.getElementById("totalOrders").textContent =
    orders.length;

  const revenue = orders
    .filter(order => order.payment_status === "paid")
    .reduce(
      (sum, order) => sum + Number(order.total_amount || 0),
      0
    );

  document.getElementById("totalRevenue").textContent =
    formatMoney(revenue);

  const lowStockCount = products.filter(product =>
    Number(product.stock_quantity) <= 5
  ).length;

  document.getElementById("lowStock").textContent =
    lowStockCount;

  renderRecentOrders();
}


/* =================================
   PRODUCTS
================================= */

async function loadProducts() {
  const table = document.getElementById("productsTable");

  table.innerHTML = `
    <tr><td colspan="7">Loading products...</td></tr>
  `;

  const { data, error } = await supabase
    .from("products")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);

    table.innerHTML = `
      <tr>
        <td colspan="7">
          Unable to load products: ${escapeHTML(error.message)}
        </td>
      </tr>
    `;

    return;
  }

  products = data || [];

  renderProducts();
  updateStatistics();
}

function renderProducts() {
  const table = document.getElementById("productsTable");

  if (!products.length) {
    table.innerHTML = `
      <tr>
        <td colspan="7">No products have been added yet.</td>
      </tr>
    `;

    return;
  }

  table.innerHTML = products.map(product => `
    <tr>
      <td><strong>${escapeHTML(product.name)}</strong></td>
      <td>${escapeHTML(product.brand)}</td>
      <td>${escapeHTML(product.category)}</td>
      <td>${formatMoney(product.price)}</td>
      <td>${Number(product.stock_quantity)}</td>

      <td>
        <span class="status ${product.is_active ? "" : "inactive"}">
          ${product.is_active ? "Active" : "Hidden"}
        </span>
      </td>

      <td>
        <button
          class="action-button edit-button"
          data-edit="${product.id}"
        >
          Edit
        </button>

        <button
          class="action-button delete-button"
          data-delete="${product.id}"
        >
          Delete
        </button>
      </td>
    </tr>
  `).join("");
}


/* =================================
   PRODUCT FORM
================================= */

const showProductFormButton =
  document.getElementById("showProductForm");

const cancelProductFormButton =
  document.getElementById("cancelProductForm");

showProductFormButton.addEventListener("click", () => {
  resetProductForm();

  productFormCard.classList.remove("hidden");

  productFormCard.scrollIntoView({
    behavior: "smooth"
  });
});

cancelProductFormButton.addEventListener("click", () => {
  productFormCard.classList.add("hidden");
  resetProductForm();
});

function resetProductForm() {
  newImages.forEach(image => {
    URL.revokeObjectURL(image.previewUrl);
  });

  productForm.reset();

  document.getElementById("productId").value = "";
  document.getElementById("productActive").checked = true;

  document.getElementById("productFormTitle").textContent =
    "Add new product";

  document.getElementById("saveProductButton").textContent =
    "Save product";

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
  return image.id || image.localKey;
}

function renderImagePreviews() {
  const allImages = [
    ...existingImages,
    ...newImages
  ];

  if (!allImages.length) {
    imagePreview.innerHTML = "";
    return;
  }

  imagePreview.innerHTML = allImages.map(image => {
    const key = getImageKey(image);
    const isPrimary = primaryImageKey === key;

    return `
      <div class="image-preview-card">

        <img
          src="${escapeHTML(image.previewUrl)}"
          alt="Product photograph"
        >

        ${isPrimary ? `
          <span class="primary-image-label">
            Main image
          </span>
        ` : ""}

        <div class="image-preview-actions">

          <button
            type="button"
            class="outline-button"
            data-primary-image="${escapeHTML(key)}"
          >
            ${isPrimary ? "Main image" : "Set as main"}
          </button>

          <button
            type="button"
            class="delete-button"
            data-remove-image="${escapeHTML(key)}"
          >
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
      showImageMessage(
        `${file.name} is not a supported image format.`,
        "error"
      );

      continue;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      showImageMessage(
        `${file.name} exceeds the 5 MB limit.`,
        "error"
      );

      continue;
    }

    const alreadySelected = newImages.some(image =>
      image.file.name === file.name &&
      image.file.size === file.size
    );

    if (alreadySelected) continue;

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

  if (removeButton) {
    const key = removeButton.dataset.removeImage;

    const newImage = newImages.find(image =>
      image.localKey === key
    );

    if (newImage) {
      URL.revokeObjectURL(newImage.previewUrl);

      newImages = newImages.filter(image =>
        image.localKey !== key
      );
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
      const remaining = [
        ...existingImages,
        ...newImages
      ];

      primaryImageKey = remaining.length
        ? getImageKey(remaining[0])
        : null;
    }

    renderImagePreviews();

    showImageMessage("Picture removed from selection.", "success");
  }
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

  const imageRecords = data || [];

  existingImages = await Promise.all(
    imageRecords.map(async image => {
      const { data: signedData, error: signedError } =
        await supabase.storage
          .from(BUCKET_NAME)
          .createSignedUrl(image.image_url, 3600);

      if (signedError) throw signedError;

      return {
        ...image,
        previewUrl: signedData.signedUrl
      };
    })
  );

  const primary = existingImages.find(image =>
    image.is_primary
  );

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
  const allImages = [
    ...existingImages,
    ...newImages
  ];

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

      const filePath =
        `${productId}/${crypto.randomUUID()}-${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from(BUCKET_NAME)
        .upload(filePath, image.file, {
          cacheControl: "3600",
          upsert: false,
          contentType: image.file.type
        });

      if (uploadError) throw uploadError;

      uploadedPaths.push(filePath);

      const imageKey = image.localKey;

      const record = {
        product_id: productId,
        image_url: filePath,
        is_primary: primaryImageKey === imageKey,
        display_order: allImages.indexOf(image)
      };

      const { data, error } = await supabase
        .from("product_images")
        .insert(record)
        .select()
        .single();

      if (error) throw error;

      insertedRecords.push(data);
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
    console.error("Image upload error:", error);

    if (uploadedPaths.length) {
      await supabase.storage
        .from(BUCKET_NAME)
        .remove(uploadedPaths);
    }

    if (insertedRecords.length) {
      await supabase
        .from("product_images")
        .delete()
        .in(
          "id",
          insertedRecords.map(record => record.id)
        );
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

    stock_quantity: Number(
      document.getElementById("productStock").value
    ),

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
    showProductMessage(
      "Please upload at least one product picture.",
      "error"
    );

    return;
  }

  const saveButton = document.getElementById("saveProductButton");

  saveButton.disabled = true;
  saveButton.textContent = "Saving...";

  try {
    let productId = id;

    showProductMessage("Saving product details...");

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

      if (error) throw error;

      productId = data.id;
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
    console.error(error);

    showProductMessage(error.message, "error");

  } finally {
    saveButton.disabled = false;

    saveButton.textContent = id
      ? "Update product"
      : "Save product";
  }
});


/* =================================
   EDIT AND DELETE PRODUCTS
================================= */

document.getElementById("productsTable").addEventListener(
  "click",
  async event => {

    const editButton = event.target.closest("[data-edit]");
    const deleteButton = event.target.closest("[data-delete]");

    if (editButton) {
      const product = products.find(item =>
        item.id === editButton.dataset.edit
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

      document.getElementById("productFormTitle").textContent =
        "Edit product";

      document.getElementById("saveProductButton").textContent =
        "Update product";

      productFormCard.classList.remove("hidden");

      showImageMessage("Loading existing pictures...");

      try {
        await loadProductImages(product.id);
        showImageMessage("Existing pictures loaded.", "success");
      } catch (error) {
        console.error(error);
        showImageMessage(error.message, "error");
      }

      productFormCard.scrollIntoView({
        behavior: "smooth"
      });
    }

    if (deleteButton) {
      const id = deleteButton.dataset.delete;

      const confirmed = confirm(
        "Are you sure you want to delete this product and its pictures?"
      );

      if (!confirmed) return;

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

          if (error) {
            console.error("Image cleanup warning:", error);
          }
        }

        await loadProducts();

      } catch (error) {
        console.error(error);
        alert(error.message);
      }
    }

  }
);


/* =================================
   ORDERS
================================= */

async function loadOrders() {
  const table = document.getElementById("ordersTable");

  table.innerHTML = `
    <tr><td colspan="7">Loading orders...</td></tr>
  `;

  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);

    table.innerHTML = `
      <tr>
        <td colspan="7">
          Unable to load orders: ${escapeHTML(error.message)}
        </td>
      </tr>
    `;

    return;
  }

  orders = data || [];

  renderOrders();
  renderRecentOrders();
  updateStatistics();
}

function renderOrders() {
  const table = document.getElementById("ordersTable");

  if (!orders.length) {
    table.innerHTML = `
      <tr><td colspan="7">No customer orders yet.</td></tr>
    `;

    return;
  }

  table.innerHTML = orders.map(order => `
    <tr>
      <td>${escapeHTML(order.customer_name)}</td>
      <td>${escapeHTML(order.customer_phone)}</td>
      <td>${escapeHTML(order.fulfilment_method)}</td>
      <td>${formatMoney(order.total_amount)}</td>
      <td>${escapeHTML(order.payment_status)}</td>
      <td>${escapeHTML(order.order_status)}</td>
      <td>${new Date(order.created_at).toLocaleDateString("en-GH")}</td>
    </tr>
  `).join("");
}

function renderRecentOrders() {
  const table = document.getElementById("recentOrders");

  if (!table) return;

  if (!orders.length) {
    table.innerHTML = `
      <tr><td colspan="4">No orders received yet.</td></tr>
    `;

    return;
  }

  table.innerHTML = orders.slice(0, 5).map(order => `
    <tr>
      <td>${escapeHTML(order.customer_name)}</td>
      <td>${formatMoney(order.total_amount)}</td>
      <td>${escapeHTML(order.order_status)}</td>
      <td>${escapeHTML(order.payment_status)}</td>
    </tr>
  `).join("");
}


/* =================================
   EXISTING SESSION
================================= */

async function checkExistingSession() {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) return;

  try {
    await openAdmin(data.session.user);

  } catch (error) {
    console.error(error);

    await supabase.auth.signOut();

    showLoginMessage(error.message, "error");
  }
}

checkExistingSession();