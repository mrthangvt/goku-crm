// V3.3 · Quyền API được kiểm tra phía máy chủ, không dựa vào vai trò do trình duyệt chọn.
export const ACCOUNTING = new Set(['admin', 'accountant']);
export const BUSINESS = new Set(['admin', 'bod', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff', 'account_lead', 'account_staff']);
export const OA_AGENTS = new Set(['admin', 'bod', 'sales_director', 'sales_lead', 'sales', 'mkt_lead', 'mkt_staff']);
export const DEPT_BY_ROLE = {
  sales_director: 'sales', sales_lead: 'sales', sales: 'sales', mkt_lead: 'marketing', mkt_staff: 'marketing',
  account_lead: 'account', account_staff: 'account', production_lead: 'production', production: 'production', accountant: 'finance'
};
export function canUseAI(user, settings) {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'project_admin') return true; // V5.22: Admin hồ sơ (làm hợp đồng) dùng AI Báo giá
  if (!BUSINESS.has(user.role)) return false;
  const dept = DEPT_BY_ROLE[user.role];
  const decision = settings?.permissions?.[dept]?.aiQuotes;
  return typeof decision === 'boolean' ? decision : (dept === 'sales' || dept === 'marketing');
}
export function canSendZalo(user) { return !!user && OA_AGENTS.has(user.role); }
export function canConfirmFinance(user) { return !!user && ACCOUNTING.has(user.role); }
