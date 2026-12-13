const VALUE = { user: { uid: 'u1', email: 'irwan.faiz@x.com' }, canDelete: true, allowedTabs: ['odyssey'] };
export const useAuth = () => VALUE;
export function AuthProvider({ children }) { return children; }
