import './styles/main.css';
import './styles/auth.css';
import './styles/chat.css';
import './styles/responsive.css';
import { LandingPage } from './pages/LandingPage.js';
import { ChatPage } from './pages/ChatPage.js';
import { register, login, logout, onAuthState, getSession, getProfile } from './services/authService.js';

const app = document.querySelector('#app');
let cleanup = null;

async function renderSession(session) {
  if (!session) {
    if (cleanup) await cleanup();
    cleanup = null;
    app.replaceChildren(LandingPage({ onLogin: login, onRegister: register }));
    return;
  }

  try {
    const profile = await getProfile(session);
    if (!profile || profile.account_status !== 'active') {
      await logout();
      return;
    }
    const chat = await ChatPage({ profile, onLogout: logout });
    app.replaceChildren(chat);
    cleanup = chat.cleanup;
  } catch (error) {
    app.replaceChildren(LandingPage({ onLogin: login, onRegister: register }));
    const message = app.querySelector('.form-message');
    if (message) message.textContent = error.message || 'Unable to load VoidChat.';
  }
}

onAuthState(renderSession);
getSession().then(renderSession);
