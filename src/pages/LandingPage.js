import { validatePassword, validateUsername } from '../utils/validators.js';
import { createThemeToggle } from '../components/ThemeToggle.js';
import logoUrl from '../styles/logo.png';

export function LandingPage({ onLogin, onRegister }) {
  const root = document.createElement('main');
  root.className = 'auth-shell';
  root.innerHTML = `
    <section class="auth-intro">
      <div class="brand-lockup"><img src="${logoUrl}" alt="" /><span>VoidChat</span></div>
      <h1>Talk Without Identity.</h1>
      <p>A quiet, shared room for conversation without profiles, followers, or personal details.</p>
    </section>
    <section class="auth-card" aria-label="Authentication">
      <div class="auth-mobile-brand"><div class="brand-lockup"><img src="${logoUrl}" alt="" /><span>VoidChat</span></div></div>
      <div class="auth-tabs">
        <button class="auth-tab active" data-tab="login">Sign in</button>
        <button class="auth-tab" data-tab="register">Sign up</button>
      </div>
      <form id="auth-form" autocomplete="off" novalidate>
        <label>Username<input name="username" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="24" required /></label>
        <label>Password<div class="password-wrap"><input name="password" type="password" autocomplete="off" maxlength="72" required /><button type="button" class="password-toggle" aria-label="Show password">Show</button></div></label>
        <label class="confirm-field" hidden>Confirm password<input name="confirmPassword" type="password" autocomplete="off" maxlength="72" /></label>
        <p class="form-message" role="alert"></p>
        <button class="primary-button" type="submit">Sign in</button>
      </form>
    </section>`;
  root.append(createThemeToggle({ floating: true }));

  let mode = 'login';
  const form = root.querySelector('#auth-form');
  const tabs = root.querySelectorAll('.auth-tab');
  const confirm = root.querySelector('.confirm-field');
  const message = root.querySelector('.form-message');
  const submit = root.querySelector('.primary-button');

  form.reset();
  form.username.value = '';
  form.password.value = '';
  form.confirmPassword.value = '';

  form.username.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      form.password.focus();
    }
  });

  [form.username, form.password, form.confirmPassword].forEach((input) => {
    input.addEventListener('input', () => {
      message.textContent = '';
    });
  });

  tabs.forEach((tab) => tab.addEventListener('click', () => {
    mode = tab.dataset.tab;
    tabs.forEach((item) => item.classList.toggle('active', item === tab));
    confirm.hidden = mode === 'login';
    form.password.autocomplete = 'off';
    submit.textContent = mode === 'login' ? 'Sign in' : 'Create account';
    message.textContent = '';
  }));

  root.querySelector('.password-toggle').addEventListener('click', (event) => {
    const input = form.password;
    input.type = input.type === 'password' ? 'text' : 'password';
    event.currentTarget.textContent = input.type === 'password' ? 'Show' : 'Hide';
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.textContent = '';
    const username = form.username.value;
    const password = form.password.value;
    const usernameError = validateUsername(username);
    if (usernameError) return message.textContent = usernameError;
    if (!password) return message.textContent = 'Password is required.';
    if (mode === 'register') {
      const passwordError = validatePassword(password);
      if (passwordError) return message.textContent = passwordError;
    }
    if (mode === 'register' && password !== form.confirmPassword.value) {
      return message.textContent = 'Passwords do not match.';
    }

    submit.disabled = true;
    submit.textContent = mode === 'login' ? 'Signing in…' : 'Creating account…';
    try {
      mode === 'login' ? await onLogin(username, password) : await onRegister(username, password);
    } catch (error) {
      const text = error instanceof Error ? error.message : 'Something went wrong.';
      message.textContent = text || 'Something went wrong.';
    } finally {
      submit.disabled = false;
      submit.textContent = mode === 'login' ? 'Sign in' : 'Create account';
    }
  });

  return root;
}
