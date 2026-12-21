import { supabase } from "./supabase-config.js";

// ==========================================
// DL SHOP CUSTOMER STOREFRONT
// Customer storefront only. Admin files are separate.
// ==========================================

const $ = (id) => document.getElementById(id);

const el = {
  productGrid: $("productGrid"),
  productSearch: $("productSearch"),
  categoryFilter: $("categoryFilter"),
  sortProducts: $("sortProducts"),
  productCount: $("productCount"),
  emptyMessage: $("emptyMessage"),
  cartButton: $("cartButton"),
  cartPanel: $("cartPanel"),
  cartOverlay: $("cartOverlay"),
  closeCartButton: $("closeCartButton"),
  cartItems: $("cartItems"),
  cartCount: $("cartCount"),
  cartTotal: $("cartTotal"),
  checkoutButton: $("checkoutButton"),
  productModal: $("productModal"),
  productModalBody: $("productModalBody"),
  closeProductModal: $("closeProductModal"),
  menuButton: $("menuButton"),
  mainNav: $("mainNav"),
  currentYear: $("currentYear")
};

const CART_KEY = "dlshop_cart";

let products = [];
let cart = readCart();

// ==========================================
// BASIC HELPERS
// ==========================================

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function formatPrice(value) {
  return new Intl.NumberFormat("en-GH", {
    style: "currency",
    currency: "GHS",
    minimumFractionDigits: 2
  }).format(Number(value) || 0);
}

function priceOf(product) {
  const value = Number(product?.price);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function stockOf(product) {
  const value = Number(product?.stock_quantity);
  return Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function readCart() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(CART_KEY) || "[]"
    );

    if (!Array.isArray(saved)) return [];

    return saved
      .filter(item =>
        item &&
        item.id != null &&
        Number.isFinite(Number(item.quantity)) &&
        Number(item.quantity) > 0
      )
      .map(item => ({
        id: String(item.id),
        quantity: Math.floor(Number(item.quantity))
      }));

  } catch (error) {
    console.warn(
      "DL SHOP: saved cart could not be read.",
      error
    );

    return [];
  }
}

function saveCart() {
  try {
    localStorage.setItem(
      CART_KEY,
      JSON.stringify(cart)
    );

  } catch (error) {
    console.error(
      "DL SHOP: could not save cart.",
      error
    );
  }
}

function normaliseCategory(value) {
  const category = String(value || "")
    .trim()
    .toLowerCase();

  if (category.includes("camera")) return "camera";
  if (category.includes("lens")) return "lens";

  return category;
}

// ==========================================
// CHECK REQUIRED HTML ELEMENTS
// ==========================================

function requiredElementsExist() {
  const required = [
    "productGrid",
    "productSearch",
    "categoryFilter",
    "sortProducts",
    "productCount",
    "emptyMessage",
    "cartButton",
    "cartPanel",
    "cartOverlay",
    "closeCartButton",
    "cartItems",
    "cartCount",
    "cartTotal",
    "checkoutButton",
    "productModal",
    "productModalBody",
    "closeProductModal",
    "menuButton",
    "mainNav"
  ];

  const missing = required.filter(key => !el[key]);

  if (missing.length) {
    console.error(
      "DL SHOP: missing HTML element IDs:",
      missing
    );

    return false;
  }

  return true;
}

// ==========================================
// IMAGE LOADING
// ==========================================

async function resolveImageUrl(image) {
  const path = String(image.image_url || "").trim();

  if (!path) return "";

  // Use an existing URL directly.

  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  // Create a signed URL for private storage images.

  const { data, error } = await supabase.storage
    .from("product-images")
    .createSignedUrl(path, 3600);

  if (error) {
    console.warn(
      "DL SHOP: could not create signed image URL for",
      path,
      error.message
    );

    return "";
  }

  return data?.signedUrl || "";
}

// Resolve image URLs concurrently with a limit, instead of waiting
// for one small batch to finish before starting the next one.
async function resolveImagesInBatches(images, concurrency = 16) {
  const output = new Array(images.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const index = nextIndex++;
      if (index >= images.length) return;

      const image = images[index];

      try {
        output[index] = {
          ...image,
          signedUrl: await resolveImageUrl(image)
        };
      } catch (error) {
        console.warn(
          "DL SHOP: image request failed.",
          image.image_url,
          error
        );

        output[index] = {
          ...image,
          signedUrl: ""
        };
      }
    }
  }

  const workerCount = Math.min(
    Math.max(1, concurrency),
    images.length
  );

  await Promise.all(
    Array.from({ length: workerCount }, () => worker())
  );

  return output;
}

// ==========================================
/* WELCOME CAMERA: reuse an existing Supabase product image. */
// ==========================================

function setHeroCameraGallery() {
  const gallery = $("heroCameraGallery");
  if (!gallery) return;

  const cameraProducts = products.filter(product =>
    normaliseCategory(product.category) === "camera" &&
    product.mainImage
  );

  if (!cameraProducts.length) {
    gallery.innerHTML =
      '<p class="hero-camera-loading">Explore our camera collection</p>';
    return;
  }

  // Prefer different brands first, then fill remaining spaces.
  // The gallery displays up to three existing camera products.
  const selected = [];
  const usedBrands = new Set();

  cameraProducts.forEach(product => {
    const brand = String(
      product.brand || product.name || "camera"
    ).trim().toLowerCase();

    if (!usedBrands.has(brand) && selected.length < 3) {
      selected.push(product);
      usedBrands.add(brand);
    }
  });

  cameraProducts.forEach(product => {
    if (
      selected.length < 3 &&
      !selected.some(item => String(item.id) === String(product.id))
    ) {
      selected.push(product);
    }
  });

  gallery.innerHTML = selected.map((product, index) => `
    <figure class="hero-camera-card hero-camera-card-${index + 1}">
      <div class="hero-camera-photo">
        <img
          src="${escapeHTML(product.mainImage)}"
          alt="${escapeHTML(product.name || "DL SHOP camera")}"
          loading="${index === 0 ? "eager" : "lazy"}"
          decoding="async"
        >
      </div>
      <figcaption>${escapeHTML(product.name || "Featured camera")}</figcaption>
    </figure>
  `).join("");

  gallery.querySelectorAll("img").forEach(image => {
    image.addEventListener("error", () => {
      const card = image.closest(".hero-camera-card");
      if (card) card.remove();
    }, { once: true });
  });
}

// ==========================================
// LOAD PRODUCTS FROM SUPABASE
// ==========================================

async function loadProducts() {
  el.productGrid.innerHTML =
    '<p class="loading-message">Loading our collection...</p>';

  el.productCount.textContent = "Loading products...";

  try {
    // Fetch the product records first. Do not make customers wait for
    // every product photo before showing the catalogue.
    const {
      data: productRows,
      error: productsError
    } = await supabase
      .from("products")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: true });

    if (productsError) throw productsError;

    const activeProducts = productRows || [];

    // Render the catalogue immediately with image placeholders.
    products = activeProducts.map(product => ({
      ...product,
      images: [],
      mainImage: ""
    }));

    reconcileCart();
    filterProducts();
    renderCart();

    if (!activeProducts.length) {
      setHeroCameraGallery();
      return;
    }

    // Request only the fields needed by the storefront, and only images
    // belonging to currently active products.
    const productIds = activeProducts.map(product => product.id);

    const {
      data: imageRows,
      error: imagesError
    } = await supabase
      .from("product_images")
      .select("id, product_id, image_url, is_primary, display_order")
      .in("product_id", productIds)
      .order("display_order", { ascending: true });

    if (imagesError) throw imagesError;

    // Resolve image URLs concurrently with a safe concurrency limit.
    const resolvedImages = await resolveImagesInBatches(
      imageRows || [],
      16
    );

    // Group images once, rather than filtering the full image list
    // separately for every product.
    const imagesByProduct = new Map();

    resolvedImages.forEach(image => {
      const key = String(image.product_id);

      if (!imagesByProduct.has(key)) {
        imagesByProduct.set(key, []);
      }

      imagesByProduct.get(key).push(image);
    });

    products = activeProducts.map(product => {
      const images = imagesByProduct.get(String(product.id)) || [];

      images.sort((a, b) => {
        if (Boolean(a.is_primary) !== Boolean(b.is_primary)) {
          return a.is_primary ? -1 : 1;
        }

        return Number(a.display_order || 0) -
          Number(b.display_order || 0);
      });

      const usable = images.filter(image => image.signedUrl);

      return {
        ...product,
        images,
        mainImage: usable[0]?.signedUrl || ""
      };
    });

    setHeroCameraGallery();
    filterProducts();

  } catch (error) {
    console.error("DL SHOP: product loading failed.", error);

    // If product rows were already rendered, keep them visible.
    if (!products.length) {
      el.productGrid.innerHTML = `
        <div class="loading-message">
          <h3>We couldn't load our products.</h3>
          <p>Please refresh the page or try again later.</p>
        </div>
      `;

      el.productCount.textContent = "Unable to load products.";
    } else {
      // Product information is still usable even if image loading fails.
      setHeroCameraGallery();
      filterProducts();
    }
  }
}

// ==========================================
// DISPLAY PRODUCTS
// ==========================================

function displayProducts(items) {
  el.productGrid.innerHTML = "";

  el.productCount.textContent =
    `${items.length} product${items.length === 1 ? "" : "s"} found`;

  el.emptyMessage.hidden = items.length !== 0;

  if (!items.length) return;

  const groups = [
    {
      key: "camera",
      title: "Digital Cameras",
      subtitle: "Find the right camera for your next shot."
    },
    {
      key: "lens",
      title: "Lenses",
      subtitle: "Explore lenses to bring your creative vision to life."
    }
  ];

  const groupedItems = new Map();

  for (const group of groups) {
    groupedItems.set(group.key, []);
  }

  const otherItems = [];

  items.forEach(product => {
    const category = normaliseCategory(product.category);

    if (groupedItems.has(category)) {
      groupedItems.get(category).push(product);
    } else {
      otherItems.push(product);
    }
  });

  const sections = [
    ...groups
      .filter(group => groupedItems.get(group.key).length)
      .map(group => ({
        ...group,
        items: groupedItems.get(group.key)
      }))
  ];

  if (otherItems.length) {
    sections.push({
      key: "other",
      title: "Other Products",
      subtitle: "More equipment from DL SHOP.",
      items: otherItems
    });
  }

  sections.forEach(section => {
    const sectionElement =
      document.createElement("section");

    sectionElement.className = "catalogue-section";

    sectionElement.id =
      section.key === "camera"
        ? "camera-section"
        : section.key === "lens"
          ? "lens-section"
          : "other-products-section";

    const heading = document.createElement("div");
    heading.className = "catalogue-section-heading";

    heading.innerHTML = `
      <div>
        <span class="eyebrow">DL SHOP COLLECTION</span>
        <h3>${escapeHTML(section.title)}</h3>
        <p>${escapeHTML(section.subtitle)}</p>
      </div>

      <span class="catalogue-section-count">
        ${section.items.length}
        item${section.items.length === 1 ? "" : "s"}
      </span>
    `;

    const grid = document.createElement("div");
    grid.className = "catalogue-section-grid";

    sectionElement.append(heading, grid);
    el.productGrid.appendChild(sectionElement);

    section.items.forEach(product => {
      const card = document.createElement("article");
      card.className = "product-card";

      const available = stockOf(product) > 0;

      const description =
        String(product.description || "");

      const shortDescription =
        description.length > 95
          ? `${description.slice(0, 95)}...`
          : description;

      const imageMarkup = product.mainImage
        ? `
          <img
            src="${escapeHTML(product.mainImage)}"
            alt="${escapeHTML(product.name || "Product")}"
            loading="lazy"
          >
        `
        : `
          <span class="image-placeholder">
            Image unavailable
          </span>
        `;

      card.innerHTML = `
        <div
          class="product-media"
          data-view-product="${escapeHTML(product.id)}"
        >
          ${imageMarkup}
        </div>

        <div class="product-info">
          <span class="product-category">
            ${escapeHTML(product.category || "Product")}
          </span>

          <h3>
            ${escapeHTML(product.name || "Unnamed product")}
          </h3>

          <p class="product-description">
            ${escapeHTML(shortDescription)}
          </p>

          <div class="product-price">
            ${formatPrice(priceOf(product))}
          </div>

          <div class="product-stock">
            ${available ? "● Available" : "● Out of stock"}
          </div>

          <button
            class="add-to-cart"
            data-add-product="${escapeHTML(product.id)}"
            ${available ? "" : "disabled"}
          >
            ${available ? "Add to Cart" : "Out of Stock"}
          </button>
        </div>
      `;

      const image =
        card.querySelector(".product-media img");

      if (image) {
        image.addEventListener("error", () => {
          const placeholder =
            document.createElement("span");

          placeholder.className = "image-placeholder";
          placeholder.textContent = "Image unavailable";

          image.replaceWith(placeholder);
        }, { once: true });
      }

      grid.appendChild(card);
    });
  });
}

// ==========================================
// CATALOGUE STYLES
// ==========================================

function injectCatalogueStyles() {
  if (document.getElementById("dlCatalogueStyles")) return;

  const style = document.createElement("style");
  style.id = "dlCatalogueStyles";

  style.textContent = `
    #productGrid {
      display: flex;
      flex-direction: column;
      gap: 44px;
    }

    .catalogue-section {
      width: 100%;
    }

    .catalogue-section-heading {
      display: flex;
      align-items: end;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 20px;
      padding-bottom: 16px;
      border-bottom: 1px solid var(--line, #e8e8e8);
    }

    .catalogue-section-heading .eyebrow {
      margin-bottom: 5px;
    }

    .catalogue-section-heading h3 {
      font-size: clamp(24px, 3vw, 32px);
      line-height: 1.2;
      letter-spacing: -1px;
    }

    .catalogue-section-heading p {
      color: var(--muted, #737373);
      font-size: 13px;
      margin-top: 6px;
    }

    .catalogue-section-count {
      flex: 0 0 auto;
      color: var(--muted, #737373);
      font-size: 12px;
      font-weight: 700;
      background: var(--soft, #f7f7f5);
      padding: 7px 11px;
      border-radius: 20px;
    }

    .catalogue-section-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 25px 18px;
      align-items: stretch;
    }

    .catalogue-section-grid .product-card {
      display: flex;
      flex-direction: column;
      min-width: 0;
      height: 100%;
    }

    .catalogue-section-grid .product-info {
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: stretch;
    }

    .catalogue-section-grid .product-info h3 {
      min-height: 42px;
    }

    .catalogue-section-grid .product-description {
      min-height: 38px;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
    }

    .catalogue-section-grid .add-to-cart {
      margin-top: auto;
    }

    .image-placeholder {
      color: var(--muted, #737373);
      font-size: 12px;
      text-align: center;
    }

    @media (max-width: 1000px) {
      .catalogue-section-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
    }

    @media (max-width: 700px) {
      #productGrid {
        gap: 34px;
      }

      .catalogue-section-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 15px 10px;
      }

      .catalogue-section-heading {
        align-items: center;
      }

      .catalogue-section-heading h3 {
        font-size: 25px;
      }

      .catalogue-section-heading p {
        font-size: 11px;
      }

      .catalogue-section-count {
        font-size: 10px;
        padding: 6px 8px;
      }
    }

    @media (max-width: 360px) {
      .catalogue-section-grid {
        grid-template-columns: 1fr;
      }
    }
  `;

  document.head.appendChild(style);
}

// ==========================================
// SEARCH, FILTER AND SORT
// ==========================================

function filterProducts() {
  if (!products.length) {
    displayProducts([]);
    return;
  }

  const search = el.productSearch.value
    .toLowerCase()
    .trim();

  const category = el.categoryFilter.value;
  const sort = el.sortProducts.value;

  let filtered = products.filter(product => {
    const text = [
      product.name,
      product.description,
      product.brand,
      product.category
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    const matchesSearch = text.includes(search);

    const matchesCategory =
      category === "all" ||
      normaliseCategory(product.category) ===
      normaliseCategory(category);

    return matchesSearch && matchesCategory;
  });

  if (sort === "price-low") {
    filtered.sort(
      (a, b) => priceOf(a) - priceOf(b)
    );
  }

  if (sort === "price-high") {
    filtered.sort(
      (a, b) => priceOf(b) - priceOf(a)
    );
  }

  if (sort === "name") {
    filtered.sort((a, b) =>
      String(a.name || "").localeCompare(
        String(b.name || "")
      )
    );
  }

  displayProducts(filtered);
}

// ==========================================
// SHOPPING CART
// ==========================================

function reconcileCart() {
  cart = cart
    .map(item => {
      const product = products.find(
        p => String(p.id) === String(item.id)
      );

      if (
        !product ||
        !product.is_active ||
        stockOf(product) < 1
      ) {
        return null;
      }

      return {
        id: String(product.id),
        name: product.name || "Product",
        price: priceOf(product),
        quantity: Math.min(
          item.quantity,
          stockOf(product)
        ),
        stock: stockOf(product)
      };
    })
    .filter(Boolean);

  saveCart();
}

function addToCart(productId) {
  const product = products.find(
    item => String(item.id) === String(productId)
  );

  if (!product) return;

  const stock = stockOf(product);

  if (stock < 1) {
    alert("Sorry, this product is out of stock.");
    return;
  }

  const existing = cart.find(
    item => String(item.id) === String(productId)
  );

  if (existing) {
    if (existing.quantity >= stock) {
      alert(
        "You have reached the available stock quantity."
      );
      return;
    }

    existing.quantity += 1;
    existing.name = product.name;
    existing.price = priceOf(product);
    existing.stock = stock;

  } else {
    cart.push({
      id: String(product.id),
      name: product.name,
      price: priceOf(product),
      quantity: 1,
      stock
    });
  }

  saveCart();
  renderCart();
}

function removeFromCart(productId) {
  cart = cart.filter(
    item => String(item.id) !== String(productId)
  );

  saveCart();
  renderCart();
}

function renderCart() {
  const quantity = cart.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const total = cart.reduce(
    (sum, item) =>
      sum + item.price * item.quantity,
    0
  );

  el.cartCount.textContent = String(quantity);
  el.cartTotal.textContent = formatPrice(total);

  el.checkoutButton.disabled = cart.length === 0;

  if (!cart.length) {
    el.cartItems.innerHTML =
      "<p>Your cart is empty.</p>";

  } else {
    el.cartItems.innerHTML = cart.map(item => `
      <div class="cart-item">
        <div>
          <h4>${escapeHTML(item.name)}</h4>
          <p>
            ${item.quantity} × ${formatPrice(item.price)}
          </p>
        </div>

        <button
          class="remove-cart-item"
          data-remove-product="${escapeHTML(item.id)}"
        >
          Remove
        </button>
      </div>
    `).join("");
  }

  saveCart();
}

// ==========================================
// CART OPEN AND CLOSE
// ==========================================

function openCart() {
  el.cartPanel.classList.add("open");

  el.cartPanel.setAttribute(
    "aria-hidden",
    "false"
  );

  el.cartOverlay.hidden = false;
}

function closeCart() {
  el.cartPanel.classList.remove("open");

  el.cartPanel.setAttribute(
    "aria-hidden",
    "true"
  );

  el.cartOverlay.hidden = true;
}

// ==========================================
// PRODUCT DETAILS AND IMAGE GALLERY
// ==========================================

function openProductDetails(productId) {
  const product = products.find(
    item => String(item.id) === String(productId)
  );

  if (!product) return;

  const available = stockOf(product) > 0;

  // Get all successfully loaded pictures.
  const galleryImages = (product.images || [])
    .filter(image => image.signedUrl)
    .map(image => image.signedUrl);

  // Fallback to the main image if needed.
  if (!galleryImages.length && product.mainImage) {
    galleryImages.push(product.mainImage);
  }

  const imageMarkup = galleryImages.length
    ? `
      <div class="dl-product-gallery">
        <div class="dl-gallery-main">
          <img
            class="modal-product-image"
            id="dlGalleryMainImage"
            src="${escapeHTML(galleryImages[0])}"
            alt="${escapeHTML(product.name || "Product")}"
          >
        </div>

        ${
          galleryImages.length > 1
            ? `
              <div class="dl-gallery-thumbnails">
                ${galleryImages.map((image, index) => `
                  <button
                    type="button"
                    class="dl-gallery-thumbnail ${index === 0 ? "active" : ""}"
                    data-gallery-index="${index}"
                    aria-label="View product image ${index + 1}"
                    aria-pressed="${index === 0}"
                  >
                    <img
                      src="${escapeHTML(image)}"
                      alt="${escapeHTML(product.name || "Product")} view ${index + 1}"
                      loading="lazy"
                    >
                  </button>
                `).join("")}
              </div>
            `
            : ""
        }
      </div>
    `
    : `
      <div class="image-placeholder">
        Image unavailable
      </div>
    `;

  el.productModalBody.innerHTML = `
    ${imageMarkup}

    <span class="product-category">
      ${escapeHTML(product.category || "Product")}
    </span>

    <h2>
      ${escapeHTML(product.name || "Product")}
    </h2>

    <p class="modal-product-description">
      ${escapeHTML(
        product.description ||
        "Contact us for product details."
      )}
    </p>

    <h3>
      ${formatPrice(priceOf(product))}
    </h3>

    <p class="product-stock">
      ${available ? "Available" : "Out of stock"}
    </p>

    <button
      class="primary-button"
      id="modalAddToCart"
      ${available ? "" : "disabled"}
    >
      Add to Cart
    </button>
  `;

  // Add gallery styles once.
  if (!document.getElementById("dlGalleryStyles")) {
    const style = document.createElement("style");
    style.id = "dlGalleryStyles";

    style.textContent = `
      .dl-product-gallery {
        width: 100%;
        margin-bottom: 20px;
      }

      .dl-gallery-main {
        width: 100%;
        height: 320px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #f7f7f5;
        border-radius: 12px;
        overflow: hidden;
      }

      .dl-gallery-main img {
        width: 100%;
        height: 100%;
        object-fit: contain;
      }

      .dl-gallery-thumbnails {
        display: flex;
        gap: 10px;
        flex-wrap: wrap;
        margin-top: 12px;
      }

      .dl-gallery-thumbnail {
        width: 68px;
        height: 68px;
        padding: 3px;
        border: 1px solid #dedede;
        border-radius: 8px;
        background: white;
        cursor: pointer;
        overflow: hidden;
      }

      .dl-gallery-thumbnail.active {
        border: 2px solid #D9A62E;
      }

      .dl-gallery-thumbnail img {
        width: 100%;
        height: 100%;
        object-fit: contain;
      }

      @media (max-width: 600px) {
        .dl-gallery-main {
          height: 250px;
        }
      }
    `;

    document.head.appendChild(style);
  }

  // Change the large image when a thumbnail is clicked.
  const mainImage = $("dlGalleryMainImage");

  el.productModalBody
    .querySelectorAll("[data-gallery-index]")
    .forEach(button => {
      button.addEventListener("click", () => {
        const index = Number(button.dataset.galleryIndex);
        const selectedImage = galleryImages[index];

        if (!selectedImage || !mainImage) return;

        mainImage.src = selectedImage;

        el.productModalBody
          .querySelectorAll(".dl-gallery-thumbnail")
          .forEach(thumbnail => {
            const active = thumbnail === button;

            thumbnail.classList.toggle("active", active);

            thumbnail.setAttribute(
              "aria-pressed",
              String(active)
            );
          });
      });
    });

  if (mainImage) {
    mainImage.addEventListener("error", () => {
      mainImage.hidden = true;
    }, { once: true });
  }

  el.productModal.hidden = false;

  const addButton = $("modalAddToCart");

  if (addButton) {
    addButton.addEventListener("click", () => {
      addToCart(product.id);
      closeProductDetails();
    });
  }
}

function closeProductDetails() {
  el.productModal.hidden = true;
}

// ==========================================
// EVENT LISTENERS
// ==========================================

function attachEvents() {
  el.productSearch.addEventListener(
    "input",
    filterProducts
  );

  el.categoryFilter.addEventListener(
    "change",
    filterProducts
  );

  el.sortProducts.addEventListener(
    "change",
    filterProducts
  );

  el.cartButton.addEventListener(
    "click",
    openCart
  );

  el.closeCartButton.addEventListener(
    "click",
    closeCart
  );

  el.cartOverlay.addEventListener(
    "click",
    closeCart
  );

  el.closeProductModal.addEventListener(
    "click",
    closeProductDetails
  );

  el.productModal.addEventListener("click", event => {
    if (event.target === el.productModal) {
      closeProductDetails();
    }
  });

  // Product catalogue actions.
  el.productGrid.addEventListener("click", event => {
    const addButton = event.target.closest(
      "[data-add-product]"
    );

    if (addButton) {
      addToCart(addButton.dataset.addProduct);
      return;
    }

    const viewTarget = event.target.closest(
      "[data-view-product]"
    );

    if (viewTarget) {
      openProductDetails(
        viewTarget.dataset.viewProduct
      );
    }
  });

  // Remove products from cart.
  el.cartItems.addEventListener("click", event => {
    const removeButton = event.target.closest(
      "[data-remove-product]"
    );

    if (removeButton) {
      removeFromCart(
        removeButton.dataset.removeProduct
      );
    }
  });

  // Mobile menu.
  el.menuButton.addEventListener("click", () => {
    el.mainNav.classList.toggle("open");
  });

  el.mainNav.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", () => {
      el.mainNav.classList.remove("open");
    });
  });

  // Keyboard controls.
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeCart();
      closeProductDetails();
      el.mainNav.classList.remove("open");
    }
  });

  // ==========================================
  // WHATSAPP CHECKOUT
  // ==========================================

  el.checkoutButton.addEventListener("click", () => {
    if (!cart.length) return;

    const total = cart.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

    const orderLines = cart.map((item, index) => {
      const subtotal = item.price * item.quantity;

      return `${index + 1}. ${item.name}
   Quantity: ${item.quantity}
   Unit price: ${formatPrice(item.price)}
   Subtotal: ${formatPrice(subtotal)}`;
    });

    const message = [
      "Hello DL SHOP, I would like to place an order.",
      "",
      "ORDER DETAILS",
      ...orderLines,
      "",
      `ORDER TOTAL: ${formatPrice(total)}`,
      "",
      "Please confirm availability and let me know the payment and delivery or collection arrangements.",
      "",
      "Thank you."
    ].join("\n");

    const whatsappUrl =
      `https://wa.me/233559426223?text=${encodeURIComponent(message)}`;

    // Keep the cart saved until the customer confirms the order.
    window.open(
      whatsappUrl,
      "_blank",
      "noopener,noreferrer"
    );
  });
}

// ==========================================
// INITIALISE STOREFRONT
// ==========================================

async function initialiseStorefront() {
  if (!requiredElementsExist()) return;

  injectCatalogueStyles();
  attachEvents();

  if (el.currentYear) {
    el.currentYear.textContent =
      String(new Date().getFullYear());
  }

  renderCart();

  await loadProducts();
}

initialiseStorefront();