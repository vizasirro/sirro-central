(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const loginView = () => byId('loginView');
  const accessView = () => byId('maternalAlertAccessView');
  const codeInput = () => byId('maternalAlertCode');
  const message = () => byId('maternalAlertAccessMsg');

  function showMessage(text, type = '') {
    const target = message();
    if (!target) return;
    target.textContent = text;
    target.className = text ? `notice ${type}`.trim() : '';
  }

  function openAccess() {
    loginView()?.classList.add('hidden');
    accessView()?.classList.remove('hidden');
    showMessage('');
    if (codeInput()) codeInput().value = '';
    window.setTimeout(() => codeInput()?.focus(), 0);
  }

  function backToLogin() {
    accessView()?.classList.add('hidden');
    loginView()?.classList.remove('hidden');
    showMessage('');
    try { window.SIRRO_AUTH_SECURITY?.mount?.('login'); } catch {}
    window.setTimeout(() => byId('loginUser')?.focus(), 0);
  }

  let submitting = false;

  async function continueAccess() {
    const code = String(codeInput()?.value || '').replace(/\D/g, '').slice(0, 4);
    const button = byId('maternalAlertContinueBtn');
    if (codeInput()) codeInput().value = code;
    if (code.length !== 4) {
      showMessage('Ingrese los cuatro dígitos de autorización.', 'error');
      codeInput()?.focus();
      return;
    }
    if (submitting) return;

    const confirmed = window.confirm(
      '¿Confirma que desea ACTIVAR una Alerta Materna real? Se notificará inmediatamente por correo a los destinatarios autorizados.'
    );
    if (!confirmed) return;

    submitting = true;
    if (button) {
      button.disabled = true;
      button.textContent = 'Activando…';
    }
    showMessage('Validando autorización y activando la alerta…');

    try {
      const { data, error } = await sb.functions.invoke('sirro-activate-maternal-alert', {
        body: { code }
      });

      if (error || !data?.ok) {
        let detail = data?.message || '';
        if (!detail && error?.context) {
          try {
            const body = await error.context.json();
            detail = body?.message || '';
          } catch {}
        }
        throw new Error(detail || 'No se pudo activar la alerta. Verifique el código e intente nuevamente.');
      }

      if (codeInput()) codeInput().value = '';
      showMessage(
        `Alerta activada correctamente. Referencia: ${data.reference}. Se enviará el aviso a ${data.recipients || 3} destinatarios.`,
        'ok'
      );
    } catch (error) {
      showMessage(
        error instanceof Error ? error.message : 'No se pudo activar la alerta. Intente nuevamente.',
        'error'
      );
      codeInput()?.focus();
    } finally {
      submitting = false;
      if (button) {
        button.disabled = false;
        button.textContent = 'Activar alerta materna';
      }
    }
  }

  function install() {
    byId('openMaternalAlertBtn')?.addEventListener('click', openAccess);
    const activateButton = byId('maternalAlertContinueBtn');
    if (activateButton) activateButton.textContent = 'Activar alerta materna';
    byId('backFromMaternalAlertBtn')?.addEventListener('click', backToLogin);
    byId('maternalAlertContinueBtn')?.addEventListener('click', continueAccess);
    codeInput()?.addEventListener('input', event => {
      event.target.value = String(event.target.value || '').replace(/\D/g, '').slice(0, 4);
      showMessage('');
    });
    codeInput()?.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        continueAccess();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        backToLogin();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', install, { once: true });
  } else {
    install();
  }
})();
