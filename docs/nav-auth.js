const loginBtn = document.getElementById("login-btn");
const signupBtn = document.getElementById("signup-btn");
const logoutBtn = document.getElementById("logout-btn");
const accountBtn = document.getElementById("account-btn");
const accountButtonAvatar = document.getElementById("account-button-avatar");
const accountEmail = document.getElementById("account-email");
const accountAvatar = document.getElementById("account-avatar");
const accountAvatarUpload = document.getElementById("account-avatar-upload");
const accountAvatarFile = document.getElementById("account-avatar-file");
const accountAddress = document.getElementById("account-address");
const accountAddressLink = document.getElementById("account-address-link");
const accountHomeMarker = document.getElementById("account-home-marker");
const accountHomeMarkerLink = document.getElementById("account-home-marker-link");
const accountStatus = document.getElementById("account-status");
const popup = document.getElementById("popup");
const accountCloseBtn = document.getElementById("account-close");
let accountDetailsRequest = 0;
let signedInUserId = null;
const ACCOUNT_ADDRESS_STORAGE_KEY = "checklist-address";
const LEGACY_HOME_MARKER_KEY = "buildSJ.localHouseMarker";
const HOME_MARKER_PREFIX = "buildSJ.localHouseMarker:";
const AVATAR_BUCKET = "avatars";
const MAX_AVATAR_SIZE = 5 * 1024 * 1024;
const AVATAR_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
function getSupabaseClient() {
  try {
    return typeof supabaseClient === "undefined" ? null : supabaseClient;
  } catch (error) {
    return null;
  }
}
function readStoredAddress() {
  try {
    return localStorage.getItem(ACCOUNT_ADDRESS_STORAGE_KEY) || "";
  } catch (error) {
    return "";
  }
}

function clearSavedLocationData(userId) {
  try {
    localStorage.removeItem(ACCOUNT_ADDRESS_STORAGE_KEY);
  } catch (error) {
    console.warn("Could not clear the saved address:", error.message || error);
  }
  try {
    localStorage.removeItem(LEGACY_HOME_MARKER_KEY);
    if (userId) localStorage.removeItem(`${HOME_MARKER_PREFIX}${userId}`);
  } catch (error) {
    console.warn("Could not clear the saved home marker:", error.message || error);
  }
}

const address = readStoredAddress();
accountAddress.textContent = address || "You haven't saved an address yet.";

function updateAvatar(element, initial, avatarUrl) {
  if (!element) return;
  element.replaceChildren(document.createTextNode(initial));

  if (typeof avatarUrl !== "string" || !avatarUrl.startsWith("https://")) return;

  const image = document.createElement("img");
  image.className = "account-avatar-image";
  image.src = avatarUrl;
  image.alt = "";
  image.setAttribute("aria-hidden", "true");
  image.referrerPolicy = "no-referrer";
  image.addEventListener("error", () => image.remove(), { once: true });
  element.appendChild(image);
}

function updateButtons(session) {
  if (loginBtn) loginBtn.hidden = !!session;
  if (signupBtn) signupBtn.hidden = !!session;
  if (logoutBtn) logoutBtn.hidden = !session;
  if (accountBtn) accountBtn.hidden = !session;

  const email = session?.user?.email;
  if (accountEmail) {
    accountEmail.textContent = email || "Email not available";
  }
  const initial = email ? email.trim().charAt(0).toUpperCase() : "B";
  const avatarUrl = session?.user?.user_metadata?.avatar_url;
  updateAvatar(accountAvatar, initial, avatarUrl);
  updateAvatar(accountButtonAvatar, initial, avatarUrl);
}

async function uploadAccountAvatar(file) {
  if (!file) return;
  if (!Object.prototype.hasOwnProperty.call(AVATAR_TYPES, file.type)) {
    throw new Error("Choose a PNG, JPEG, or WebP image.");
  }
  if (file.size > MAX_AVATAR_SIZE) {
    throw new Error("Choose an image smaller than 5 MB.");
  }

  const client = getSupabaseClient();
  if (!client) throw new Error("Sign in again to change your photo.");
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  const session = sessionData.session;
  if (!session) throw new Error("Sign in again to change your photo.");
  const previousPath = session.user.user_metadata?.avatar_path;

  const fileToken = window.crypto?.randomUUID
    ? window.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const objectPath = `${session.user.id}/${fileToken}-avatar.${AVATAR_TYPES[file.type]}`;
  const { error: uploadError } = await client.storage
    .from(AVATAR_BUCKET)
    .upload(objectPath, file, {
      cacheControl: "3600",
      contentType: file.type,
      upsert: false,
    });
  if (uploadError) throw uploadError;

  const { data: currentData, error: currentError } = await client.auth.getSession();
  if (currentError) throw currentError;
  if (!currentData.session || currentData.session.user.id !== session.user.id) {
    throw new Error("Your account changed while the photo was uploading. Try again.");
  }

  const { data: publicData } = client.storage
    .from(AVATAR_BUCKET)
    .getPublicUrl(objectPath);
  const avatarUrl = `${publicData.publicUrl}?v=${Date.now()}`;
  const { data, error } = await client.auth.updateUser({
    data: { avatar_url: avatarUrl, avatar_path: objectPath },
  });
  if (error) throw error;

  updateButtons({ user: data.user });

  if (
    typeof previousPath === "string" &&
    previousPath.startsWith(`${session.user.id}/`) &&
    previousPath !== objectPath
  ) {
    const { error: removeError } = await client.storage
      .from(AVATAR_BUCKET)
      .remove([previousPath]);
    if (removeError) {
      console.warn("Could not remove the previous profile picture:", removeError.message || removeError);
    }
  }
}

accountAvatarUpload?.addEventListener("click", () => accountAvatarFile?.click());

accountAvatarFile?.addEventListener("change", async () => {
  const file = accountAvatarFile.files?.[0];
  if (!file) return;

  if (accountAvatarUpload) accountAvatarUpload.disabled = true;
  if (accountStatus) accountStatus.textContent = "Uploading your photo…";
  try {
    await uploadAccountAvatar(file);
    if (accountStatus) accountStatus.textContent = "Your photo has been updated.";
  } catch (error) {
    console.error("Could not update the profile picture:", error.message || error);
    if (accountStatus) {
      const message = error.message || "Please try again.";
      accountStatus.textContent = message.toLowerCase().includes("bucket not found")
        ? "Photo storage isn't set up yet. Ask a site admin to apply the avatar storage migration in Supabase."
        : `We couldn't update your photo: ${message}`;
    }
  } finally {
    accountAvatarFile.value = "";
    if (accountAvatarUpload) accountAvatarUpload.disabled = false;
  }
});

function updateHomeMarker(session) {
  if (!accountHomeMarker || !accountHomeMarkerLink) return;

  if (!session) {
    accountHomeMarker.textContent = "Sign in to see the home marker saved on this browser.";
    accountHomeMarkerLink.textContent = "Open map";
    return;
  }

  try {
    const stored = localStorage.getItem(`buildSJ.localHouseMarker:${session.user.id}`);
    const marker = stored ? JSON.parse(stored) : null;
    const coordinates = marker && marker.coordinates;
    const validCoordinates =
      Array.isArray(coordinates) &&
      coordinates.length === 2 &&
      Number.isFinite(coordinates[0]) &&
      Number.isFinite(coordinates[1]) &&
      coordinates[0] >= -180 &&
      coordinates[0] <= 180 &&
      coordinates[1] >= -90 &&
      coordinates[1] <= 90;

    accountHomeMarker.textContent = validCoordinates
      ? "Saved in this browser"
      : "No home marker saved on this browser";
    accountHomeMarkerLink.textContent = validCoordinates ? "View map" : "Set on map";
  } catch (error) {
    console.error("Could not check the locally saved home marker:", error.message || error);
    accountHomeMarker.textContent = "We couldn't check for a home marker in this browser.";
    accountHomeMarkerLink.textContent = "Open map";
  }
}

async function updateAccountDetails(session) {
  const request = ++accountDetailsRequest;
  if (accountStatus) accountStatus.textContent = "";
  updateHomeMarker(session);

  if (!accountAddress) return;

  if (!session) {
    accountAddress.textContent = "Sign in to see the address saved to your account.";
    if (accountAddressLink) accountAddressLink.textContent = "Add address";
    return;
  }

  const address = readStoredAddress();

  if (request !== accountDetailsRequest) return;

  accountAddress.textContent = address || "You haven't saved an address yet.";
  if (accountAddressLink) {
    accountAddressLink.textContent = address ? "Update" : "Add address";
  }
}

function refreshAccountDetails() {
  const request = ++accountDetailsRequest;
  const client = getSupabaseClient();
  if (!client) {
    updateAccountDetails(null);
    return;
  }
  client.auth.getSession()
    .then(({ data, error }) => {
      if (error) throw error;
      if (request !== accountDetailsRequest) return;
      updateAccountDetails(data.session);
    })
    .catch(error => {
      if (request !== accountDetailsRequest) return;
      console.error("Could not refresh account details:", error.message || error);
      if (accountAddress) accountAddress.textContent = "We couldn't load your saved address.";
      if (accountHomeMarker) accountHomeMarker.textContent = "We couldn't check for a home marker in this browser.";
    });
}

const authClient = getSupabaseClient();
if (authClient) {
  authClient.auth.getSession()
    .then(({ data: { session }, error }) => {
      if (error) throw error;
      signedInUserId = session?.user?.id || null;
      updateButtons(session);
      updateAccountDetails(session);
    })
    .catch(error => {
      console.error("Could not load the signed-in account:", error.message || error);
      updateButtons(null);
      updateAccountDetails(null);
    });

  authClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      clearSavedLocationData(signedInUserId);
      signedInUserId = null;
    } else if (session?.user?.id) {
      signedInUserId = session.user.id;
    }
    updateButtons(session);
    window.setTimeout(() => updateAccountDetails(session), 0);
  });
} else {
  updateButtons(null);
  updateAccountDetails(null);
}

logoutBtn?.addEventListener("click", async () => {
  logoutBtn.disabled = true;
  if (accountStatus) accountStatus.textContent = "";

  try {
    const client = getSupabaseClient();
    if (!client) throw new Error("Supabase is not available.");
    const { data: sessionData } = await client.auth.getSession();
    const userId = sessionData?.session?.user?.id || signedInUserId;
    const { error } = await client.auth.signOut();
    if (error) throw error;
    clearSavedLocationData(userId);
    window.location.href = "home.html";
  } catch (error) {
    console.error("Could not sign out:", error.message || error);
    if (accountStatus) accountStatus.textContent = "We couldn't sign you out. Please try again.";
  } finally {
    logoutBtn.disabled = false;
  }
});

function openPopup() {
  if (!popup) return;
  popup.style.display = "flex";
  popup.setAttribute("aria-hidden", "false");
  accountBtn?.setAttribute("aria-expanded", "true");
  refreshAccountDetails();
  accountCloseBtn?.focus();
}

function closePopup() {
  if (!popup) return;
  popup.style.display = "none";
  popup.setAttribute("aria-hidden", "true");
  accountBtn?.setAttribute("aria-expanded", "false");
  accountBtn?.focus();
}

accountBtn?.addEventListener("click", openPopup);
accountCloseBtn?.addEventListener("click", closePopup);

popup?.addEventListener("click", event => {
  if (event.target === popup) closePopup();
});

popup?.addEventListener("keydown", event => {
  if (event.key !== "Tab") return;

  const focusable = Array.from(
    popup.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
  ).filter(element => !element.hidden && element.getClientRects().length > 0);

  if (!focusable.length) return;

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const activeIndex = focusable.indexOf(document.activeElement);

  if (event.shiftKey && activeIndex <= 0) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && activeIndex === focusable.length - 1) {
    event.preventDefault();
    first.focus();
  }
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && popup?.style.display === "flex") {
    closePopup();
  }
});
