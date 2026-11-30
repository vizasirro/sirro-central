(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const value = id => String(byId(id)?.value || '').trim();
  const loginView = () => byId('loginView');
  const accessView = () => byId('maternalAlertAccessView');
  const form = () => byId('maternalAlertForm');
  const codeGate = () => byId('maternalAlertCodeGate');
  const codeInput = () => byId('maternalAlertCode');
  const message = () => byId('maternalAlertAccessMsg');
  const TEST_MODE = true;

  function showMessage(text, type = '') {
    const target = message();
    if (!target) return;
    target.textContent = text;
    target.className = text ? `notice ${type}`.trim() : '';
  }

  function resetForm() {
    form()?.reset();
    if (codeInput()) codeInput().value = '';
    codeGate()?.classList.remove('hidden');
    form()?.classList.add('hidden');
    byId('maternalPatientIdentity')?.removeAttribute('disabled');
    byId('maternalOtherEmergencyWrap')?.classList.add('hidden');
    byId('maternalOtherEmergency')?.removeAttribute('required');
    byId('maternalOtherHospitalWrap')?.classList.add('hidden');
    byId('maternalOtherHospital')?.removeAttribute('required');
  }

  function openAccess() {
    loginView()?.classList.add('hidden');
    accessView()?.classList.remove('hidden');
    resetForm();
    showMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => codeInput()?.focus(), 0);
  }

  let validatingCode = false;

  async function continueToForm() {
    const code = value('maternalAlertCode').replace(/\D/g, '').slice(0, 4);
    const button = byId('maternalAlertCodeContinueBtn');
    if (codeInput()) codeInput().value = code;
    if (code.length !== 4) {
      showMessage('Ingrese los cuatro dígitos de autorización.', 'error');
      codeInput()?.focus();
      return;
    }
    if (validatingCode) return;

    validatingCode = true;
    if (button) {
      button.disabled = true;
      button.textContent = 'VALIDANDO CÓDIGO…';
    }
    codeGate()?.classList.remove('hidden');
    form()?.classList.add('hidden');
    showMessage('Validando el código de autorización…');

    try {
      const { data, error } = await sb.functions.invoke('sirro-activate-maternal-alert', {
        body: { code, mode: 'VALIDAR_CODIGO' }
      });
      if (error || !data?.ok) {
        let detail = data?.message || '';
        if (!detail && error?.context) {
          try {
            const body = await error.context.json();
            detail = body?.message || '';
          } catch {}
        }
        throw new Error(detail || 'Código incorrecto. No puede abrir el formulario.');
      }

      codeGate()?.classList.add('hidden');
      form()?.classList.remove('hidden');
      showMessage('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      window.setTimeout(() => byId('maternalPatientName')?.focus(), 0);
    } catch (error) {
      codeGate()?.classList.remove('hidden');
      form()?.classList.add('hidden');
      showMessage(
        error instanceof Error ? error.message : 'Código incorrecto. No puede abrir el formulario.',
        'error'
      );
      codeInput()?.focus();
      codeInput()?.select();
    } finally {
      validatingCode = false;
      if (button) {
        button.disabled = false;
        button.textContent = 'CONTINUAR AL FORMULARIO';
      }
    }
  }

  function returnToCode() {
    codeGate()?.classList.remove('hidden');
    form()?.classList.add('hidden');
    if (codeInput()) codeInput().value = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => codeInput()?.focus(), 0);
  }

  function backToLogin() {
    accessView()?.classList.add('hidden');
    loginView()?.classList.remove('hidden');
    resetForm();
    showMessage('');
    try { window.SIRRO_AUTH_SECURITY?.mount?.('login'); } catch {}
    window.setTimeout(() => byId('loginUser')?.focus(), 0);
  }

  function onlyDigits(id, max) {
    const input = byId(id);
    if (!input) return;
    input.addEventListener('input', () => {
      input.value = String(input.value || '').replace(/\D/g, '').slice(0, max);
      showMessage('');
    });
  }

  function selectedCauses() {
    return [...document.querySelectorAll('.maternal-alert-cause:checked')].map(input => input.value);
  }

  function updateIdentity() {
    const pending = Boolean(byId('maternalIdentityPending')?.checked);
    const identity = byId('maternalPatientIdentity');
    if (!identity) return;
    identity.disabled = pending;
    identity.required = !pending;
    if (pending) identity.value = '';
  }

  function updateOtherCause() {
    const checked = Boolean(byId('maternalOtherCauseCheck')?.checked);
    byId('maternalOtherEmergencyWrap')?.classList.toggle('hidden', !checked);
    const detail = byId('maternalOtherEmergency');
    if (detail) {
      detail.required = checked;
      if (!checked) detail.value = '';
    }
  }

  function updateHospital() {
    const isOther = value('maternalDestinationHospital') === 'OTRO';
    byId('maternalOtherHospitalWrap')?.classList.toggle('hidden', !isOther);
    const other = byId('maternalOtherHospital');
    if (other) {
      other.required = isOther;
      if (!isOther) other.value = '';
    }
  }

  function alertPayload() {
    return {
      patientName: value('maternalPatientName'),
      patientIdentity: value('maternalPatientIdentity'),
      identityPending: Boolean(byId('maternalIdentityPending')?.checked),
      patientAge: value('maternalPatientAge'),
      obstetricStatus: value('maternalObstetricStatus'),
      familyPhone: value('maternalFamilyPhone'),
      causes: selectedCauses(),
      otherEmergency: value('maternalOtherEmergency'),
      alertLevel: value('maternalAlertLevelValue'),
      consciousness: value('maternalConsciousness'),
      systolicPressure: value('maternalSystolicPressure'),
      diastolicPressure: value('maternalDiastolicPressure'),
      pulse: value('maternalPulse'),
      temperature: value('maternalTemperature'),
      oxygenSaturation: value('maternalOxygenSaturation'),
      bleeding: value('maternalBleeding'),
      transferDecision: value('maternalTransferDecisionValue'),
      destinationHospital: value('maternalDestinationHospital') === 'OTRO'
        ? value('maternalOtherHospital')
        : value('maternalDestinationHospital'),
      ambulanceStatus: value('maternalAmbulanceStatus'),
      driverStatus: value('maternalDriverStatus'),
      initialCareTime: value('maternalInitialCareTime'),
      departureTime: value('maternalDepartureTime'),
      measures: value('maternalMeasures'),
      testMode: TEST_MODE
    };
  }

  let submitting = false;

  async function activateAlert(event) {
    event?.preventDefault();
    const alertForm = form();
    if (!alertForm?.reportValidity()) return;

    const code = value('maternalAlertCode').replace(/\D/g, '').slice(0, 4);
    if (codeInput()) codeInput().value = code;
    if (code.length !== 4) {
      showMessage('Ingrese los cuatro dígitos de autorización.', 'error');
      codeInput()?.focus();
      return;
    }
    if (!selectedCauses().length) {
      showMessage('Seleccione al menos una causa observada.', 'error');
      byId('maternalAlertCauses')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (submitting) return;

    const confirmed = window.confirm(
      '¿Confirma que desea ENVIAR esta PRUEBA de Alerta Materna? Se enviará a los tres destinatarios autorizados como SIMULACIÓN y no requerirá acción operativa.'
    );
    if (!confirmed) return;

    submitting = true;
    const button = byId('maternalAlertContinueBtn');
    if (button) {
      button.disabled = true;
      button.textContent = 'Enviando prueba…';
    }
    showMessage('Validando autorización, registrando la simulación y enviando los correos de prueba…');

    try {
      const { data, error } = await sb.functions.invoke('sirro-activate-maternal-alert', {
        body: { code, alert: alertPayload() }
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

      const delivery = data.email_dispatch === false
        ? 'El aviso quedó registrado y continuará reintentándose automáticamente.'
        : 'El envío de correo fue iniciado de inmediato.';
      resetForm();
      showMessage(
        `Prueba de Alerta Materna enviada correctamente. Referencia: ${data.reference}. Se notificó a ${data.recipients || 3} destinatarios como simulación. ${delivery}`,
        'ok'
      );
      message()?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (error) {
      const errorText = error instanceof Error ? error.message : 'No se pudo activar la alerta. Intente nuevamente.';
      if (/c[oó]digo/i.test(errorText)) returnToCode();
      showMessage(errorText, 'error');
      message()?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } finally {
      submitting = false;
      if (button) {
        button.disabled = false;
        button.textContent = 'ENVIAR ALERTA DE PRUEBA';
      }
    }
  }

  function install() {
    byId('openMaternalAlertBtn')?.addEventListener('click', openAccess);
    byId('maternalAlertCodeContinueBtn')?.addEventListener('click', continueToForm);
    byId('backFromMaternalAlertBtn')?.addEventListener('click', backToLogin);
    byId('cancelMaternalAlertBtn')?.addEventListener('click', backToLogin);
    form()?.addEventListener('submit', activateAlert);
    byId('maternalIdentityPending')?.addEventListener('change', updateIdentity);
    byId('maternalOtherCauseCheck')?.addEventListener('change', updateOtherCause);
    byId('maternalDestinationHospital')?.addEventListener('change', updateHospital);
    document.querySelectorAll('.maternal-alert-cause').forEach(input => input.addEventListener('change', () => showMessage('')));
    ['maternalPatientIdentity', 'maternalFamilyPhone', 'maternalAlertCode'].forEach((id, index) => onlyDigits(id, index === 0 ? 13 : index === 1 ? 8 : 4));
    codeInput()?.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        continueToForm();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        backToLogin();
      }
    });
    updateIdentity();
    updateOtherCause();
    updateHospital();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once: true });
  else install();
})();
