import { updateProfile, uploadAvatar } from '../services/profileService.js';

export function ProfileSettingsModal({ profile, onClose, onSaved }) {
  const modal = document.createElement('div');
  modal.className = 'profile-modal-backdrop';
  modal.innerHTML = `
    <section class="profile-modal" role="dialog" aria-modal="true" aria-label="Profile settings">
      <header><div><h2>Profile settings</h2><p>@${escapeHtml(profile.username)}</p></div><button class="profile-close" aria-label="Close">×</button></header>
      <form class="profile-form">
        <div class="avatar-editor">
          <div class="profile-avatar-preview">${avatarMarkup(profile)}</div>
          <label class="avatar-upload">Change photo<input name="avatar" type="file" accept="image/jpeg,image/png,image/webp,image/gif" /></label>
        </div>
        <label>Display name<input name="display_name" maxlength="50" value="${escapeHtml(profile.display_name || '')}" placeholder="Optional display name" /></label>
        <label>Bio<textarea name="bio" maxlength="300" rows="4" placeholder="A short bio">${escapeHtml(profile.bio || '')}</textarea><small><span class="bio-count">${(profile.bio || '').length}</span>/300</small></label>
        <label>Social link 1<input name="social_link_1" type="url" maxlength="500" value="${escapeHtml(profile.social_link_1 || '')}" placeholder="https://" /></label>
        <label>Social link 2<input name="social_link_2" type="url" maxlength="500" value="${escapeHtml(profile.social_link_2 || '')}" placeholder="https://" /></label>
        <p class="profile-message" role="alert"></p>
        <div class="profile-actions"><button type="button" class="profile-cancel">Cancel</button><button type="submit" class="profile-save">Save profile</button></div>
      </form>
    </section>`;

  const form = modal.querySelector('.profile-form');
  const message = modal.querySelector('.profile-message');
  const save = modal.querySelector('.profile-save');
  const preview = modal.querySelector('.profile-avatar-preview');

  modal.querySelector('.profile-close').addEventListener('click', onClose);
  modal.querySelector('.profile-cancel').addEventListener('click', onClose);
  modal.addEventListener('click', (event) => { if (event.target === modal) onClose(); });

  form.bio.addEventListener('input', () => {
    modal.querySelector('.bio-count').textContent = form.bio.value.length;
  });

  form.avatar.addEventListener('change', () => {
    const file = form.avatar.files?.[0];
    if (!file) return;
    preview.innerHTML = `<img src="${URL.createObjectURL(file)}" alt="Profile preview" />`;
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.textContent = '';
    save.disabled = true;
    save.textContent = 'Saving…';
    try {
      let avatarUrl = profile.avatar_url;
      const file = form.avatar.files?.[0];
      if (file) avatarUrl = await uploadAvatar(profile.id, file);

      const socialLinks = [form.social_link_1.value.trim(), form.social_link_2.value.trim()];
      if (socialLinks.some((link) => link && !/^https?:\/\/[^\s]+$/.test(link))) {
        throw new Error('Social links must begin with http:// or https://.');
      }

      const saved = await updateProfile(profile.id, {
        display_name: form.display_name.value.trim() || null,
        bio: form.bio.value.trim() || null,
        avatar_url: avatarUrl,
        social_link_1: socialLinks[0] || null,
        social_link_2: socialLinks[1] || null
      });
      onSaved(saved);
      onClose();
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : 'Unable to save profile.';
    } finally {
      save.disabled = false;
      save.textContent = 'Save profile';
    }
  });

  return modal;
}

function avatarMarkup(profile) {
  if (profile.avatar_url) return `<img src="${escapeHtml(profile.avatar_url)}" alt="" />`;
  return escapeHtml((profile.display_name || profile.username).slice(0, 1).toUpperCase());
}

function escapeHtml(value) {
  const element = document.createElement('div');
  element.textContent = String(value);
  return element.innerHTML;
}
