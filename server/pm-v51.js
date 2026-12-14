// Goku CRM V5.1 · Quản lý dự án V5.1 (Epic → User Story → Task, chuyển trạng thái, ẩn Brief với sản xuất)
//  - Quy tắc chuyển trạng thái Dự án / Epic / User Story / Task nằm trong server/pm.js (checkPmWrite, transitionMissing),
//    trình duyệt lấy cùng một bộ quy tắc qua /api/pm/meta.
//  - Nhân sự sản xuất (production, production_lead) KHÔNG nhận link Brief / link báo giá: máy chủ bỏ các trường này khỏi
//    dữ liệu gửi xuống (/api/state, /api/state/changes) và giữ nguyên giá trị cũ khi họ lưu bản ghi (không xoá / sửa được).
//  - Hoàn thành Task / User Story KHÔNG đăng vào nhóm chat. V5.4: thông báo hoàn thành theo cấp, theo từng người theo dõi
//    dự án (hộp thông báo + đẩy, sự kiện pm_done) – xem server/pm-v54.js.
import { registerFieldGuard } from './field-guard.js';
import { BRIEF_HIDDEN_ROLES, BRIEF_FIELDS } from './pm.js';
import { mount as mountPm54 } from './pm-v54.js'; // V5.4: thông báo hoàn thành theo cấp + ngày hoàn thành tự động
import { mountPmx } from './pmx.js'; // V5.13: Project Manager là modul gốc của CRM (thay cho nhúng pm.goku.agency)
import { mountPmxImport } from './pmx-import.js'; // V5.13: chuyển dữ liệu từ Goku PM
import { mountPmx516 } from './pmx-v516.js'; // V5.16: feedback → việc nhắc, phân tích tiến độ cho Trợ lý AI, xuất Excel / XML

export const hideBriefFor = user => !!user && BRIEF_HIDDEN_ROLES.includes(user.role);
// Dự án: projects.brief (tạo tự động từ link báo giá / brief của Cơ hội), các tên trường link brief khác nếu có
registerFieldGuard('projects', BRIEF_FIELDS, hideBriefFor);
// Epic / Task / User Story: phòng khi có người dán link brief vào bản ghi con
registerFieldGuard('pmEpics', ['brief', 'briefLink', 'briefUrl'], hideBriefFor);
registerFieldGuard('pmTasks', ['brief', 'briefLink', 'briefUrl'], hideBriefFor);
// Cơ hội: mặc định sản xuất không thấy Cơ hội, nhưng nếu Admin mở phạm vi thì vẫn không lộ brief / link báo giá
registerFieldGuard('deals', ['brief', 'quotationDoc'], hideBriefFor);

export function mount(app, { wrap, requireAuth }) {
  // Cho giao diện biết người đang đăng nhập có bị ẩn Brief không (giao diện ẩn ô Brief; máy chủ vẫn là nơi chặn thật)
  app.get('/api/pm51/me', requireAuth, wrap(req => ({ ok: true, hideBrief: hideBriefFor(req.user), roles: BRIEF_HIDDEN_ROLES })));
  mountPm54(app, { wrap, requireAuth });
  mountPmxImport(app, { wrap, requireAuth }); // trước mountPmx: tải gói lên là luồng nhị phân
  mountPmx516(app, { wrap, requireAuth }); // trước mountPmx (đường dẫn /nodes/:id/resolve, /export, /digest)
  mountPmx(app, { wrap, requireAuth });
}
