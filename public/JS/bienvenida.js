const welcomeDialog = document.getElementById('welcome-dialog');

welcomeDialog.addEventListener('cancel', event => event.preventDefault());
welcomeDialog.showModal();
