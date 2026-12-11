
import { supabase } from "../supabase-config.js";

const BUCKET = "product-images";
const MAX_SIZE = 5 * 1024 * 1024;

const folderInput = document.getElementById("folder");
const fileCount = document.getElementById("fileCount");
const scanButton = document.getElementById("scanButton");
const uploadButton = document.getElementById("uploadButton");
const results = document.getElementById("results");
const status = document.getElementById("status");
const progress = document.getElementById("progress");

const mappings = [
  { slug: "canon-6d-99-new", prefix: "canon6d99new" },
  { slug: "canon-eos-6d-mark-ii", prefix: "canon6dmarkii" },
  { slug: "canon-eos-5d-mark-iii", prefix: "canon5dmarkiii" },
  { slug: "canon-eos-5d-mark-iv", prefix: "canon5dmarkiv" },
  { slug: "canon-g7-x-mark-iii", prefix: "canong7xmarkiii" },
  { slug: "canon-eos-r6-mark-ii", prefix: "canonr6markii" },
  { slug: "sony-zv-e10", prefix: "sonyzve10" },
  { slug: "sony-zv-e10-ii", prefix: "sonyzve10ii" },
  { slug: "canon-eos-r6", prefix: "r6" },
  { slug: "canon-eos-r7", prefix: "r7" },
  { slug: "sony-fx30", prefix: "fx30" },
  { slug: "sony-fx3", prefix: "fx3" },
  { slug: "sony-a7-iv", prefix: "a7iv" },
  { slug: "canon-eos-r8", prefix: "r8" },
  { slug: "50mm-f18-prime-lens", prefix: "50mm" },
  { slug: "canon-rf-24-105mm-f4-l-is-usm", prefix: "rf24105" },
  { slug: "canon-ef-24-70mm-f28l-ii-usm", prefix: "ef2470" },
  { slug: "sigma-85mm-f14-dg-hsm-art", prefix: "sigma85" },
  { slug: "sigma-35mm-f14", prefix: "sigma35" }
];

let selectedFiles = [];
let matches = [];
let adminReady = false;

function normalize(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function message(text, type = "") {
  status.className = type;
  status.textContent = text;
}

function log(text, type = "") {
  const row = document.createElement("div");
  row.className = `item ${type}`;
  row.textContent = text;
  results.appendChild(row);
}

async function verifyAdmin() {
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    throw new Error("Please sign in to the DL SHOP admin dashboard first.");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .maybeSingle();

  if (profileError) throw profileError;

  if (!profile || profile.role !== "admin") {
    throw new Error("Administrator access is required.");
  }

  adminReady = true;
}

folderInput.addEventListener("change", () => {
  selectedFiles = Array.from(folderInput.files || []);

  fileCount.textContent =
    `${selectedFiles.length} files selected.`;

  scanButton.disabled = selectedFiles.length === 0;
  uploadButton.disabled = true;

  matches = [];
  results.innerHTML = "";
  message("");
});

scanButton.addEventListener("click", async () => {
  scanButton.disabled = true;
  uploadButton.disabled = true;
  results.innerHTML = "";

  try {
    message("Checking administrator access...");
    await verifyAdmin();

    message("Reading products from Supabase...");

    const { data: products, error } = await supabase
      .from("products")
      .select("id, name, slug")
      .in("slug", mappings.map(item => item.slug));

    if (error) throw error;

    const productBySlug = new Map(
      (products || []).map(product => [product.slug, product])
    );

    const { data: imageRows, error: imageError } = await supabase
      .from("product_images")
      .select("product_id");

    if (imageError) throw imageError;

    const existingCounts = new Map();

    for (const image of imageRows || []) {
      existingCounts.set(
        image.product_id,
        (existingCounts.get(image.product_id) || 0) + 1
      );
    }

    const normalizedFiles = selectedFiles.map(file => ({
      file,
      name: normalize(file.name)
    }));

    matches = [];

    for (const mapping of mappings) {
      const product = productBySlug.get(mapping.slug);

      if (!product) {
        log(`Product not found in database: ${mapping.slug}`, "error");
        continue;
      }

      const existingCount = existingCounts.get(product.id) || 0;

      if (existingCount > 0) {
        log(`${product.name}: skipped — ${existingCount} photograph(s) already linked.`, "warning");
        continue;
      }

      const prefix = mapping.prefix;

      const matched = normalizedFiles
        .filter(item => {
          const name = item.name;

          return (
            name.startsWith(prefix) &&
            /^\d+(jpeg|jpg|png|webp)$/.test(name.slice(prefix.length))
          );
        })
        .sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, {
          numeric: true
        }))
        .map(item => item.file);

      if (!matched.length) {
        log(`${product.name}: no matching photographs found.`, "error");
        continue;
      }

      const validFiles = matched.filter(file => {
        const validType = [
          "image/jpeg",
          "image/png",
          "image/webp"
        ].includes(file.type);

        if (!validType) {
          log(`${file.name}: unsupported image format.`, "error");
          return false;
        }

        if (file.size > MAX_SIZE) {
          log(`${file.name}: larger than 5 MB.`, "error");
          return false;
        }

        return true;
      });

      if (!validFiles.length) continue;

      matches.push({
        product,
        files: validFiles
      });

      log(`${product.name}: ${validFiles.length} photograph(s) matched.`, "success");
    }

    const total = matches.reduce(
      (sum, item) => sum + item.files.length,
      0
    );

    message(
      `${matches.length} products matched. ${total} photographs ready.`
    );

    uploadButton.disabled = !matches.length;

  } catch (error) {
    console.error(error);
    message(error.message, "error");
  } finally {
    scanButton.disabled = false;
  }
});

uploadButton.addEventListener("click", async () => {
  if (!adminReady || !matches.length) return;

  const total = matches.reduce(
    (sum, item) => sum + item.files.length,
    0
  );

  const confirmed = confirm(
    `Upload ${total} photographs for ${matches.length} products to DL SHOP?`
  );

  if (!confirmed) return;

  uploadButton.disabled = true;
  scanButton.disabled = true;
  progress.value = 0;
  results.innerHTML = "";

  let completed = 0;
  let uploaded = 0;
  let failed = 0;

  for (const item of matches) {
    const product = item.product;
    const uploadedPaths = [];
    const insertedIds = [];

    try {
      // Check again before uploading to prevent duplicate records.
      const { data: existing, error: checkError } = await supabase
        .from("product_images")
        .select("id")
        .eq("product_id", product.id)
        .limit(1);

      if (checkError) throw checkError;

      if (existing && existing.length) {
        log(`${product.name}: skipped because pictures now exist.`, "warning");
        completed += item.files.length;
        progress.value = Math.round(completed / total * 100);
        continue;
      }

      for (const [index, file] of item.files.entries()) {
        const extension = file.name.split(".").pop().toLowerCase();
        const path =
          `${product.id}/${crypto.randomUUID()}.${extension}`;

        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(path, file, {
            cacheControl: "3600",
            upsert: false,
            contentType: file.type
          });

        if (uploadError) throw uploadError;

        uploadedPaths.push(path);

        const { data: record, error: insertError } = await supabase
          .from("product_images")
          .insert({
            product_id: product.id,
            image_url: path,
            is_primary: index === 0,
            display_order: index
          })
          .select("id")
          .single();

        if (insertError) throw insertError;

        insertedIds.push(record.id);

        completed++;
        uploaded++;
        progress.value = Math.round(completed / total * 100);
      }

      log(
        `${product.name}: ${item.files.length} photographs uploaded successfully.`,
        "success"
      );

    } catch (error) {
      console.error(product.name, error);

      if (insertedIds.length) {
        await supabase
          .from("product_images")
          .delete()
          .in("id", insertedIds);
      }

      if (uploadedPaths.length) {
        await supabase.storage
          .from(BUCKET)
          .remove(uploadedPaths);
      }

      failed++;
      completed += item.files.length - uploadedPaths.length;
      progress.value = Math.round(completed / total * 100);

      log(`${product.name}: upload failed — ${error.message}`, "error");
    }
  }

  message(
    `Finished. ${uploaded} photographs uploaded. ${failed} product group(s) failed.`,
    failed ? "warning" : "success"
  );

  uploadButton.disabled = true;
  scanButton.disabled = false;
});
