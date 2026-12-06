/**
 * whatsapp.js
 * -----------------------------------------------------------------
 * Helper utility to generate reliable https://wa.me/ links.
 * Works consistently across both mobile devices and desktop browsers
 * without relying on the native whatsapp:// protocol handler.
 * -----------------------------------------------------------------
 */

export function normalizeWhatsAppPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';

  // Strip international 00 prefix (e.g. 00923... -> 923...)
  if (digits.startsWith('00')) {
    return digits.slice(2);
  }

  // Convert local Pakistani 03XXXXXXXXX format to 923XXXXXXXXX
  if (digits.length === 11 && digits.startsWith('0')) {
    return `92${digits.slice(1)}`;
  }

  // Convert 10-digit 3XXXXXXXXX format to 923XXXXXXXXX
  if (digits.length === 10 && digits.startsWith('3')) {
    return `92${digits}`;
  }

  return digits;
}

export function getWhatsAppLink(phone, text) {
  const cleanPhone = normalizeWhatsAppPhone(phone);
  const trimmedText = (text || '').trim();
  const baseUrl = `https://wa.me/${cleanPhone}`;

  if (!trimmedText) {
    return baseUrl;
  }

  return `${baseUrl}?text=${encodeURIComponent(trimmedText)}`;
}
