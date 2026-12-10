
import { supabase } from "./supabase-config.js";

// ==========================================
// DL SHOP CUSTOMER ACCOUNTS
// ==========================================

const byId = (id) => document.getElementById(id);

const modal = byId("customerAuthModal");
const signInButton = byId("signInButton");
const createAccountButton = byId("createAccountButton");
const form = byId("customerAuthForm");
const message = byId("authMessage");
const nameWrap = byId("authNameWrap");
const passwordInput = byId("authPassword");
const submitButton = byId("authSubmit");
const tabs = [...document.querySelectorAll("[data-auth-mode]")];

let mode = "signin";
let currentSession = null;

function showMessage(text = "", type = "info") {
  message.textContent = text;
  message.dataset.type = type;
}

function setMode(nextMode) {
  mode = nextMode;

  const signedIn = Boolean(currentSession?.user);

  byId("authTitle").textContent =
    mode === "signup"
      ? "Create your account"
      : "Welcome back";

  byId("authIntro").textContent =
    mode === "signup"
      ? "Create a DL SHOP customer account with your name, email and password."
      : "Sign in to your DL SHOP customer account.";

  nameWrap.hidden = mode !== "signup";

  passwordInput.autocomplete =
    mode === "signup"
      ? "new-password"
      : "current-password";

  submitButton.textContent =
    mode === "signup"
      ? "Create Account"
      : "Sign In";

  byId("authForgot").hidden =
    mode !== "signin" || signedIn;

  byId("authTabs").hidden = signedIn;

  tabs.forEach(tab => {
    tab.classList.toggle(
      "active",
      tab.dataset.authMode === mode
    );
  });

  form.hidden = signedIn;
  byId("authSignedIn").hidden = !signedIn;

  showMessage("");
}

function openModal(nextMode) {
  if (nextMode) setMode(nextMode);

  modal.hidden = false;
  document.body.classList.add("auth-open");

  if (!currentSession?.user) {
    byId("authEmail").focus();
  }
}

function closeModal() {
  modal.hidden = true;
  document.body.classList.remove("auth-open");
  showMessage("");
}

function updateAccountUI(session) {
  currentSession = session;

  const user = session?.user;

  signInButton.textContent =
    user ? "My Account" : "Sign In";

  createAccountButton.hidden = Boolean(user);

  signInButton.setAttribute(
    "aria-label",
    user
      ? "Open my customer account"
      : "Sign in to your customer account"
  );

  byId("authTabs").hidden = Boolean(user);
  form.hidden = Boolean(user);
  byId("authSignedIn").hidden = !user;

  byId("authForgot").hidden =
    Boolean(user) || mode !== "signin";

  if (user) {
    byId("authTitle").textContent =
      "Your DL SHOP account";

    byId("authIntro").textContent =
      "Your account is signed in on this device.";

    byId("authUserEmail").textContent =
      user.email || "Signed-in customer";

  } else {
    setMode(mode);
  }
}

// ==========================================
// BUTTON EVENTS
// ==========================================

signInButton?.addEventListener("click", () => {
  openModal("signin");
});

createAccountButton?.addEventListener("click", () => {
  openModal("signup");
});

byId("authClose")?.addEventListener(
  "click",
  closeModal
);

modal?.addEventListener("click", (event) => {
  if (event.target === modal) {
    closeModal();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !modal.hidden) {
    closeModal();
  }
});

tabs.forEach(tab => {
  tab.addEventListener("click", () => {
    setMode(tab.dataset.authMode);
  });
});

// ==========================================
// SIGN UP AND SIGN IN
// ==========================================

form?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = byId("authEmail").value.trim();
  const password = passwordInput.value;
  const fullName = byId("authName").value.trim();

  if (mode === "signup" && !fullName) {
    showMessage("Please enter your full name.", "error");
    return;
  }

  submitButton.disabled = true;

  showMessage(
    mode === "signup"
      ? "Creating your account..."
      : "Signing you in..."
  );

  try {
    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName
          }
        }
      });

      if (error) throw error;

      if (data.session) {
        showMessage(
          "Your account has been created and you are signed in.",
          "success"
        );

      } else {
        setMode("signin");

        showMessage(
          "Account created. Please check your email and confirm your address before signing in.",
          "success"
        );
      }

    } else {
      const { error } =
        await supabase.auth.signInWithPassword({
          email,
          password
        });

      if (error) throw error;

      showMessage(
        "You are signed in successfully.",
        "success"
      );
    }

  } catch (error) {
    showMessage(
      error.message ||
      "We couldn't complete that request. Please try again.",
      "error"
    );

  } finally {
    submitButton.disabled = false;
  }
});

// ==========================================
// FORGOT PASSWORD
// ==========================================

byId("authForgot")?.addEventListener(
  "click",
  async () => {
    const email = byId("authEmail").value.trim();

    if (!email) {
      showMessage(
        "Enter your email address first, then select Forgot your password.",
        "error"
      );

      byId("authEmail").focus();
      return;
    }

    showMessage("Sending password reset email...");

    try {
      const { error } =
        await supabase.auth.resetPasswordForEmail(
          email,
          {
            redirectTo:
              window.location.origin +
              window.location.pathname
          }
        );

      if (error) throw error;

      showMessage(
        "If an account exists for that email, a password reset link has been sent.",
        "success"
      );

    } catch (error) {
      showMessage(
        error.message ||
        "We couldn't send the reset email.",
        "error"
      );
    }
  }
);

// ==========================================
// SIGN OUT
// ==========================================

byId("authSignOut")?.addEventListener(
  "click",
  async () => {
    const button = byId("authSignOut");
    button.disabled = true;

    try {
      const { error } = await supabase.auth.signOut();

      if (error) throw error;

      showMessage("You have signed out.", "success");
      setMode("signin");

    } catch (error) {
      showMessage(
        error.message ||
        "Unable to sign out. Please try again.",
        "error"
      );

    } finally {
      button.disabled = false;
    }
  }
);

// ==========================================
// INITIALISE CUSTOMER AUTHENTICATION
// ==========================================

async function initialiseCustomerAuth() {
  try {
    const { data, error } =
      await supabase.auth.getSession();

    if (error) throw error;

    updateAccountUI(data.session);

    supabase.auth.onAuthStateChange(
      (_event, session) => {
        updateAccountUI(session);
      }
    );

  } catch (error) {
    console.error(
      "DL SHOP customer authentication could not initialise:",
      error
    );

    signInButton.disabled = true;
    createAccountButton.disabled = true;

    signInButton.title =
      "Customer accounts are temporarily unavailable. Check the Supabase connection.";

    showMessage(
      "Customer accounts could not connect to Supabase. Please check your connection and try again.",
      "error"
    );
  }
}

initialiseCustomerAuth();
