import './styles/main.css';
import './styles/auth.css';
import './styles/chat.css';
import './styles/profile.css';
import './styles/private-notifications.css';
import './styles/sections.css';
import './styles/responsive.css';
import { LandingPage } from './pages/LandingPage.js';
import { ChatPage } from './pages/ChatPage.js';
import { register, login, logout, onAuthState, getSession, getProfile } from './services/authService.js';

const app = document.querySelector('#app');
let cleanup = null;
let renderedUserId = null;
let rendering = false;
let pendingSession = undefined;

async function renderSession(session) {
  if (rendering) {
    pendingSession = session;
    return;
  }
  if (session && renderedUserId === session.user.id) return;
  rendering = true;
  if (!session) {
    if (cleanup) await cleanup();
    cleanup = null;
    renderedUserId = null;
    app.replaceChildren(LandingPage({ onLogin: login, onRegister: register }));
    rendering = false;
    if (pendingSession !== undefined) {
      const next = pendingSession;
      pendingSession = undefined;
      await renderSession(next);
    }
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
    renderedUserId = session.user.id;
  } catch (error) {
    app.replaceChildren(LandingPage({ onLogin: login, onRegister: register }));
    const message = app.querySelector('.form-message');
    if (message) message.textContent = error.message || 'Unable to load VoidChat.';
  } finally {
    rendering = false;
    if (pendingSession !== undefined) {
      const next = pendingSession;
      pendingSession = undefined;
      await renderSession(next);
    }
  }
}

onAuthState(renderSession);
getSession().then(renderSession);
