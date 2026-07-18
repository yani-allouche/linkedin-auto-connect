// Dispatcher
chrome.storage.local.get(['user'], (res) => {
  if (res.user) {
    window.location.href = 'main.html';
  } else {
    window.location.href = 'login.html';
  }
});
