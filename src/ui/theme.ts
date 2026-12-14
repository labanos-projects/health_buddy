import { StyleSheet } from 'react-native';

export const colors = {
  bg: '#F6F7F4',
  card: '#FFFFFF',
  text: '#1C2321',
  muted: '#6B7570',
  accent: '#2F7D5B',
  danger: '#B3412E',
  border: '#E2E5E0',
};

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  card: {
    backgroundColor: colors.card, borderRadius: 14, padding: 14, gap: 8,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  h2: { fontSize: 17, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text, backgroundColor: '#FBFCFA',
  },
  button: {
    backgroundColor: colors.accent, borderRadius: 10, paddingVertical: 12,
    paddingHorizontal: 16, alignItems: 'center',
  },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  buttonOutline: {
    borderWidth: 1, borderColor: colors.accent, borderRadius: 10, paddingVertical: 12,
    paddingHorizontal: 16, alignItems: 'center',
  },
  buttonOutlineText: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  chip: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 999,
    paddingHorizontal: 12, paddingVertical: 6,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
});
