/** Chaves de cache do React Query, centralizadas para evitar erros de digitação. */
export const queryKeys = {
  student: ['student'] as const,
  modalities: ['modalities'] as const,
  classes: ['classes'] as const,
  myBookings: ['my-bookings'] as const,
  settings: ['settings'] as const,
  phoneRegistered: (phone: string) => ['phone-registered', phone] as const,
}
