const ADDRESS_STORAGE_KEY = "checklist-address";

function saveAddressToLocalStorage(address) {
  const input = document.getElementById("checklist-address-input");
  const value = String(address || input?.value || "").trim();

  try {
    if (value) {
      localStorage.setItem(ADDRESS_STORAGE_KEY, value);
    } else {
      localStorage.removeItem(ADDRESS_STORAGE_KEY);
    }
    return true;
  } catch (error) {
    return false;
  }
}

function loadAddressFromLocalStorage() {
  try {
    return localStorage.getItem(ADDRESS_STORAGE_KEY) || "";
  } catch (error) {
    return "";
  }
}

window.saveAddressLocally = saveAddressToLocalStorage;
window.loadSavedAddressLocally = loadAddressFromLocalStorage;