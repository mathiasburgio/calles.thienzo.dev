document.getElementById('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const error = document.getElementById('login-error');
  const button = form.querySelector('button');
  error.hidden = true;
  button.disabled = true;
  try {
    const response = await fetch('/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: form.email.value, password: form.password.value }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'No se pudo iniciar sesión.');
    window.location.assign('/panel');
  } catch (err) {
    error.textContent = err.message || 'No se pudo conectar con el servidor.';
    error.hidden = false;
  } finally { button.disabled = false; }
});
