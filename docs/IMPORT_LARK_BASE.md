# Goku CRM V5.9 · Nhập / Xuất dữ liệu Hợp đồng (Lark Base `.base` và Excel)

Modul **contracts 5.9.0** (+ **finance 5.9.0**: tôn trọng cờ `importedHistoric`). Không đổi lõi (core 5.6.0).

| Thành phần | Tệp |
|---|---|
| Bộ chuyển đổi dùng chung (trình duyệt + máy chủ, offline) | `public/assets/js/v59/lark-base.js` (`window.GokuLarkBase`) |
| Giao diện Nhập / Xuất (trang Hợp đồng) | `public/assets/js/v59/contracts-io.js`, `public/assets/css/v59-contracts-io.css` |
| API máy chủ (mount có sẵn của modul Hợp đồng) | `server/contracts-v59.js` (được `server/contracts-v51.js` gọi `mount59`) |
| Không sinh việc cho HĐ lịch sử | `server/contracts-v58.js` (`plannedTasks`) |
| Hoá đơn "Có" thiếu ngày (Lark) | `public/assets/js/v58/payment-terms.js` (`invoiceIssued`) |
| Sổ thu chi bỏ qua phiếu lịch sử | `public/assets/js/v56/finance-calc.js` (`receiptTxn`) |
| Kiểm thử | `test/contracts-v59.test.js` (tệp `.base` nhỏ tự dựng, tên giả) |

## 1. Tệp `.base` của Lark

JSON `{ gzipSnapshot, gzipExtraInfo, gzipBaseRole, gzipAccessConfig, gzipDashboard, gzipAutomation, gzipFormConfigs, sign }`.
Chỉ dùng `gzipSnapshot` = base64(gzip(JSON mảng bảng)); mỗi phần tử `{ schema: { base, tableMap, data: { table: { meta, fieldMap }, recordMap, recordMeta } } }`.
Bảng nhận diện theo **tên** (không phân biệt dấu / hoa thường): Dự án, Khách hàng, Contact, Cơ hội, Hợp đồng, Phiếu thu
(bảng khác – vd "Hoa Hồng 2025" – bỏ qua). Trường nhận diện theo tên; trường lạ bỏ qua.

Giải mã ô (`cellValue`):

| Kiểu Lark | Giá trị thô | Giải mã |
|---|---|---|
| 1 văn bản / 13 | `[{type:'text',text}, {type:'url',text,link}]` | nối `text` |
| 2 số | số | số |
| 3 lựa chọn đơn, 24 luồng (stage) | mã `optXXXX` | tên lựa chọn (bảng lựa chọn **toàn base** – tra cứu bảng khác vẫn giải mã được) |
| 4 nhiều lựa chọn | `[opt…]` | mảng tên |
| 5 ngày | ms epoch | `YYYY-MM-DD` theo giờ Việt Nam (+7) |
| 7 checkbox | bool | bool |
| 11 người | `{users:[{name}]}` | mảng họ tên |
| 15 URL | `[{text,link}]` | link (chỉ nhận `http(s)://`) |
| 18 / 21 liên kết | `[recId]` | mảng record id |
| 19 tra cứu / 20 công thức | chuỗi `{"bus_type":[…],"data":[…]}` | theo `bus_type`: 1 văn bản, 2/202 số, 3 mã lựa chọn → tên, 11 người, 15 URL, 201 chuỗi, 203 lỗi → rỗng |
| 1005 tự tăng | `[{number}]` | số |
| 17 tệp, 3001 nút, 1001–1004 | – | bỏ qua |

Giới hạn: tệp ≤ 30 MB, sau giải nén ≤ 300 MB, ≤ 20.000 bản ghi / bảng. Trình duyệt giải nén bằng `DecompressionStream('gzip')`,
máy chủ bằng `zlib.gunzipSync(maxOutputLength)`. Mọi chuỗi giữ dạng văn bản và được escape khi hiển thị; máy chủ **làm sạch**
lại gói dữ liệu (`sanitize`: chỉ giữ trường biết trước, cắt độ dài, ép kiểu số / ngày, link phải là http(s)).

## 2. Bảng ánh xạ Lark → CRM

### Khách hàng → `customers`
| Lark | CRM |
|---|---|
| Tên Khách hàng (thiếu → Tên Công ty) | `name` |
| Tên Công ty | `legalName` (+ dòng trong `note`) |
| MST | `taxCode` |
| Địa chỉ trên GPKD | `address` |
| Email nhận hoá đơn | `email`, `invoiceEmail` |
| Tên và SĐT nhận thư từ | dòng trong `note` |
| Brand (Goku / Kame / Mabu) | `brands[]` |
| Sales | `owner` (khớp tài khoản theo họ tên) |
| mã định danh | `code` = `KH<số>` |
| Dự án (liên kết) | `projectNames[]` + `note` "Dự án BĐS: …"; Miền → `region`, Khu vực → `city` (KHÔNG tạo dự án PM) |
| Ngày nhập | `createdAt` |
| record id | `larkId` (+ `importSource`, `importId`, `importedAt`, `importedBy`) |

### Contact → `contacts`
Tên liên hệ → `name`; Số điện thoại → `phone`; Email → `email`; Chức vụ → `position`; Phòng ban → `department`; Ghi chú,
Mức độ thân thiết, Sinh nhật / Năm sinh → `note` (+ `closeness`, `birthday`, `birthYear`); Khách hàng → `customerId` + `company`;
Sales → `owner`; Ngày tạo Contact → `createdAt`.

### Cơ hội → `deals` (id dạng **số** như CRM)
| Lark | CRM |
|---|---|
| Mã Báo giá (công thức rỗng → `"QUOTE" & Mã định danh`) | `quote` |
| Tên cơ hội (công thức rỗng → `Khách hàng - Tên Dự án - Dịch vụ`) | `name`; Tên Dự án → `projectName` |
| Dịch vụ (nhiều lựa chọn) | `service` (nối) + `serviceItems[0]` |
| Giá bán / Chiết khấu / Tiền Thuế | `price` (trước chiết khấu) / `discount` / `vat` (% = thuế ÷ (giá − CK)) |
| Tình trạng: Mới·Brief → Brief, Báo giá, Chờ chốt, Chốt, **Xong → Hoàn thành**, Pending, Thất bại | `status` (+ `larkStatus`) |
| Nguồn: Marketing / Sales | `origin`: Marketing / Sales / Quan hệ |
| Sales / Sales 2 / Account | `sales` / `sales2` / `account` |
| Ngày tạo / Ngày chốt / Deadline | `created`, `createdAt` / `closedAt` (Chốt / Hoàn thành) / `deadline` |
| Link Báo giá / Link Brief | `quotationDoc` / `brief` |
| Loại cơ hội / Lý do không chốt / Chiết khấu MKT / Trạng thái HĐ | `dealType` / `lostReason` / `mktDiscount` / `larkContractStatus` |

### Hợp đồng → `contracts`
| Lark | CRM |
|---|---|
| Mã Hợp đồng (`Brand/QUOTExxxx`; rỗng hoặc "/" → `Goku/<Quote>` hoặc `LARK-…` + cảnh báo) | `code` |
| Tên Hợp đồng / Mã Báo giá | `name` / `quote` |
| Cơ hội / KH / Contact (liên kết) | `dealId` / `customerId` + `customer` / `contactId` + `contact` |
| Sales, Sales 2, Account (tra cứu từ cơ hội) / Người làm | `sales`, `sales2`, `account` / `preparer` (Sales Admin) |
| Ngày ký Hợp đồng | `signDate`, `start` |
| Giá bán / Chiết khấu / Thuế GTGT % / Tiền Thuế | `grossValue` / `discount` / `vatRate` (0·5·8·10; VAT hỗn hợp nhiều dịch vụ → tỷ lệ chính xác, giữ đúng tiền thuế) / `vatAmount` |
| Phát sinh +/- (trước VAT) + Tiền thuế (thay đổi) | 1 dòng `acceptance[]` (inc/dec, % VAT để VAT phát sinh = "Tiền thuế (thay đổi)" − VAT HĐ gốc), `acceptanceTotal`; `value`/`vatAmount`/`total` tính đúng công thức `contractMoney` của lõi |
| Giá trị nghiệm thu thực tế sau Thuế GTGT | đối chiếu với `total` (lệch → cảnh báo) |
| Đợt 1…Đợt 4 + Số đợt thanh toán | `schedule[]` V5.8: `{id, label:'Đợt n', percent, amount, due:'', condition}` – tổng đợt khớp tổng HĐ → đúng số tiền; lệch (thường là số trước VAT / trước phát sinh) → **giữ tỷ lệ**; không có → dựng theo "Đợt n" của phiếu thu (thiếu → thêm "Phần còn lại"), không có gì → "Thanh toán 100%" |
| Cột tháng `6/2026 … 12/2026` (kế hoạch thu) | `expectedDate` = ngày cuối tháng, `confidence: 'medium'`, `expectedNote` (tháng phủ lần lượt phần còn phải thu của các đợt). **Trong tệp CRM.base hiện tại các cột này đều trống.** |
| Link scan / Link Folder / Link nghiệm thu | `scanLink` (+ `link`) / `folderLink` / `acceptanceLink` |
| Trạng thái Hợp đồng (tra cứu) + Luồng Hợp đồng / Luồng không HĐ | `status`: Cancel → Đã huỷ; luồng **Xong → Hoàn thành** (+ `docsComplete`); Chờ thanh toán / Chờ giấy tờ hoặc đã có tiền → Đang thực hiện; có ngày ký → Đã ký; còn lại Nháp |
| Trạng thái HĐ = "Không có Hợp đồng" | `contractType: 'nocontract'`, `invoiceRequired: false` |
| Số tiền đã thanh toán / còn lại | `larkPaid` / `larkLeft` (chỉ để đối chiếu) |

### Phiếu thu → `receipts`
| Lark | CRM |
|---|---|
| (không có mã) | `code` = `PTL-<năm>-<số>` (đánh số theo ngày, giữ nguyên khi nhập lại) |
| Hợp đồng (liên kết) | `contractId` (không gắn HĐ → **lỗi, bỏ qua**) |
| Đợt ("Đợt 2 (30%)", "Đợt 1 - xuất HĐ chung…") | `stageId` = đợt số n của HĐ; "Chi phí…" + HĐ 1 đợt → đợt duy nhất; còn lại để trống (đối trừ tuần tự) |
| Ngày thanh toán | `date`, `receivedDate`; **có → "Đã xác nhận"** (`step:'paid'`, `confirmedBy/At`); không → "Chờ xác nhận" (`step:'issued'`) |
| Luồng phiếu "Đã kết thúc" + chưa thanh toán | `status: 'Đã huỷ'` (`cancelledBy`) |
| Tổng tiền thanh toán / Thành tiền trước Thuế / Tiền Thuế | `amount` / `preTax` / `taxAmount` |
| Hình thức: Chuyển khoản Công ty / Tiền mặt | `method`: Chuyển khoản / Tiền mặt (→ tài khoản quỹ theo cài đặt Tài chính) |
| Trạng thái Hoá đơn (Có / Không có), Ngày ký Hoá đơn, Nội dung Hoá đơn | `noInvoice`, `invoiceIssued`, `invoiceDate`, `invoiceNote` |
| Tên Công ty (tra cứu) / Người làm / Hồ sơ | `payer` / `createdBy` / `docsStatus` |

Người (Sales / Account / Người làm) → khớp tài khoản CRM theo **họ tên** (bỏ dấu, không phân biệt hoa thường) hoặc tên đăng nhập;
không khớp → giữ họ tên dạng văn bản + cảnh báo "Người chưa khớp tài khoản" (tạo tài khoản đúng họ tên trước khi nhập để phạm vi
dữ liệu của Sales hoạt động).

## 3. Khớp trùng & chế độ khi trùng

| Loại | Thứ tự khớp |
|---|---|
| Hợp đồng | mã tham chiếu Excel (`crm_<id>`) → `larkId` → mã HĐ → mã Quote (chỉ khi cùng khách hàng) |
| Khách hàng | `larkId` → MST (≥ 8 số) → tên chuẩn hoá (bỏ "Công ty / TNHH / CP…") → tên công ty |
| Liên hệ | `larkId` → SĐT (chuẩn hoá +84) → email → tên + khách hàng |
| Cơ hội | `larkId` → mã Quote (chỉ khi cùng khách hàng – CRM đánh số Quote riêng, có thể trùng số với Lark) |
| Phiếu thu | `larkId` → (HĐ + đợt + số tiền + ngày) |

Khớp theo mã / MST / tên chỉ với bản ghi CRM **chưa có `larkId`** (2 khách Lark cùng MST cho 2 thương hiệu vẫn tách riêng như nguồn);
danh sách "Trùng với dữ liệu đang có trong CRM" hiện trong xem trước để kiểm tra.

Chế độ: **Bỏ qua** (mặc định) · **Cập nhật trường còn trống** · **Ghi đè** (giữ id, liên kết, lịch sử, trường máy chủ: mốc, điều khoản
V5.8 – lịch có căn cứ tính hạn không bị ghi đè –, bước kế toán, hoa hồng, hồ sơ; HĐ đã có phiếu thu lập trong CRM thì không đổi tiền /
lịch). Phiếu thu "Đã xác nhận" trong CRM không bao giờ bị sửa. Excel: chỉ thêm phiếu thu mới, không sửa hồ sơ khách / liên hệ.
Nhập lại cùng tệp (mọi chế độ) → 0 bản ghi ghi (so sánh bỏ qua dấu thời gian của chính lần nhập).

## 4. Nhập ở máy chủ – chống spam, Sổ thu chi, hoàn tác

- API: `POST /api/contracts59/import/preview` (`.base` dạng nhị phân ≤ 30 MB, hoặc gói Excel JSON), `POST …/plan` (đổi năm / chế độ),
  `POST …/commit`, `GET …/history`, `POST …/:id/undo`. Phiên xem trước giữ 30 phút trong bộ nhớ, gắn với người tải.
- Quyền (kiểm tra ở máy chủ): xem trước – Admin, BOD, Sales Admin (`project_admin`), **Kế toán (chỉ xem trước)**; nhập / hoàn tác –
  Admin, BOD, Sales Admin. Lý do Kế toán không nhập: nhập tạo hợp đồng / khách hàng (quyền của Sales Admin), Kế toán đối chiếu số liệu.
- Ghi: **một giao dịch SQLite** cho cả 5 khoá, ghi trực tiếp theo bản ghi vào `kv_items` đúng định dạng lõi (`rev` mới → trình duyệt
  đồng bộ chênh lệch). Không qua `applyOps` / `serverUpdate` nên luồng tự động của lõi KHÔNG chạy cho dữ liệu lịch sử:
  không tạo HĐ nháp / dự án / việc từ cơ hội Chốt, không thông báo "phiếu thu chờ xác nhận", không việc nhắc thu.
- Dữ liệu được dựng để các lần lưu SAU của người dùng cũng không sinh việc: cơ hội Chốt/Hoàn thành có `closedAt`; đợt thanh toán
  `due` rỗng (lõi `reminders.js` / `workflow.js` bỏ qua – Sales Admin nhập căn cứ tính hạn V5.8 khi cần theo dõi); phiếu chờ ở bước
  `issued` (không sinh việc "hoá đơn nháp"); `contracts-v58.js` bỏ qua HĐ có `importSource` ký trước hôm nay khi xuất hiện lần đầu.
- Sau khi ghi: tính lại lịch V5.8 (trong bộ nhớ trước khi ghi) và gọi `syncReceipts()` của Tài chính: phiếu "Đã xác nhận" →
  dòng **Thu** (`rcp_<id phiếu>`) theo hình thức thanh toán. **Ngày trước ngày số dư đầu kỳ** của tài khoản quỹ (mặc định 01/01 năm cài
  Tài chính): dòng vẫn có trong Sổ thu chi nhưng **không cộng vào số dư / báo cáo tháng của tài khoản** (đã nằm trong số dư đầu kỳ –
  `accountStats` của finance-calc). Kết quả nhập báo rõ số dòng & số tiền trước ngày đầu kỳ. Tắt tuỳ chọn "Ghi phiếu thu đã thu vào Sổ
  thu chi" → phiếu có `importedHistoric: true`, Tài chính bỏ qua (gỡ khỏi sổ nếu đã ghi).
- Lịch sử: bảng `contract59_imports` (ai, lúc nào, tệp, chế độ, năm, số lượng, tổng tiền, kết quả sổ thu chi, dấu vân tay bản ghi đã
  ghi, bản cũ bị ghi đè). **Hoàn tác** lần nhập gần nhất: xoá bản ghi do lần đó tạo + khôi phục bản bị ghi đè; dừng an toàn (409) nếu
  bản ghi đã bị sửa sau khi nhập hoặc có phiếu thu / HĐ / cơ hội mới gắn vào. Sổ thu chi đồng bộ lại (dòng của phiếu đã xoá bị gỡ).

## 5. Excel

- **Mẫu nhập** (nút "Tải mẫu nhập Excel"): sheet *Hợp đồng* (`TPL.contracts`: Mã HĐ, Mã Quote, Tên, Khách hàng, MST, Người liên hệ,
  SĐT, Sales, Account, Người làm, Ngày ký dd/mm/yyyy, Trạng thái, Hình thức, Giá trị trước CK, Chiết khấu, VAT %, Phát sinh, Tổng sau
  VAT, Đợt 1–4, 3 link, Ghi chú, Mã tham chiếu), sheet *Phiếu thu* (Mã HĐ, Đợt, Ngày thanh toán, Số tiền, Hình thức, Ngày hoá đơn,
  Không xuất hoá đơn, Ghi chú, Mã tham chiếu), sheet *Hướng dẫn*. "Tổng sau VAT" là số chốt (tiền thuế = tổng − trước VAT − phát sinh).
- **Xuất Excel** (theo bộ lọc hiện tại hoặc tất cả được xem): sheet *Hợp đồng* = đúng cột mẫu (+ Đã thu, Còn phải thu, Quá hạn,
  % hoa hồng chỉ khi người xem được phép – Admin / Admin hồ sơ không có cột này vì máy chủ đã ẩn trường), *Lịch thanh toán* (đợt: căn
  cứ, ngày mốc, số ngày, đến hạn HĐ, hạn dự kiến, dự kiến tiền về, mức tin cậy, đã thu, chờ xác nhận, còn lại, trạng thái),
  *Phiếu thu*. Số tiền dạng số. Xuất → sửa → nhập lại: khớp theo "Mã tham chiếu" (record id Lark hoặc `crm_<id>`).

## 6. Bản offline

Nút Nhập chạy toàn bộ trong trình duyệt (`readBase` + `convert` + `plan`), ghi vào dữ liệu trong `localStorage`, cập nhật
`state.v35Flow` để luồng offline không sinh việc; lịch sử & hoàn tác lưu ở `state.contractImports59`. Báo nếu vượt dung lượng lưu.

## 7. Đối chiếu số liệu với Lark (V5.9.1 – khớp 100%)

Modul **contracts 5.9.1** + **revenue 5.9.1** (lõi 5.6.0 không đổi).

- **Tiền từng HĐ khớp đúng từng đồng** (`money5` trong `lark-base.js`): HĐ gốc sau VAT = "Giá sau VAT" (VAT gốc = Giá sau VAT − Giá trước
  VAT, % VAT chọn sao cho `round(trước VAT × % / 100)` = đúng tiền thuế – VAT hỗn hợp giữ tỷ lệ chính xác); giá trị sau phát sinh trước
  thuế = "Giá trị nghiệm thu thực tế trước Thuế GTGT"; tổng sau phát sinh = "Giá trị nghiệm thu thực tế sau Thuế GTGT". VAT phát sinh =
  phần còn lại – kể cả dòng phát sinh thiếu "Tiền thuế (thay đổi)" (suy từ giá trị nghiệm thu thực tế, có thể âm khi Lark không tính thuế
  phần phát sinh; dòng phát sinh ghi chú rõ). Sửa phát sinh trong CRM giữ nguyên % VAT chính xác của dòng nhập khi không đổi.
- **`larkRef`** (chỉ đọc, lưu trên HĐ khi nhập): `total` (Giá sau VAT), `pre`, `tax`, `adjust`, `taxOverride`, `actualPre`, `actualTotal`,
  `paid` (Số tiền đã thanh toán), `left` (Số tiền còn lại), `pending`.
- **Thu thừa**: không làm tròn về 0 – HĐ thu > tổng hiện "Khách trả thừa X đ"; số tổng: Còn phải thu (dương), Thu thừa, **Còn lại ròng**
  (= tổng − đã thu, như "Số tiền còn lại" của Lark). Thu thừa không tạo nhắc nợ / dự báo: mọi đợt của HĐ đó coi là đã thu đủ.
- **Bảng "Đối chiếu với Lark"** (`reconcile` / `reconcilePlan`): theo năm ký + tổng cộng – Giá sau VAT gốc, Phát sinh, Giá trị nghiệm thu
  thực tế, Đã thanh toán, Còn lại ròng (Lark ↔ CRM, tính cả HĐ huỷ như Lark). Chênh 0 → "Khớp 100%"; lệch → danh sách HĐ kèm lý do.
  HĐ trùng TÊN mà Lark đếm phiếu thu chéo (Lark lọc phiếu theo tên) → "lệch do Lark đếm chéo – tổng khớp", không tính lỗi (dòng Lark
  dùng số đã khử đếm chéo, số Lark ghi nhận hiện mờ). Có ở: xem trước, kết quả nhập, nút **≡ Đối chiếu Lark** trên trang Hợp đồng,
  báo cáo Excel (sheet "Hướng dẫn" ghi rõ "KHÔNG DÙNG TỆP NÀY ĐỂ NHẬP").
- **Nhập lại để cập nhật**: tuỳ chọn **"Cập nhật số liệu từ Lark"** (`refresh`) – HĐ đã có cùng `larkId` được cập nhật `grossValue`,
  `discount`, `value`, `vatRate`, `vatAmount`, `total`, `acceptance`, `acceptanceTotal`, `larkRef`, `larkPaid`, `larkLeft` ở MỌI chế độ (kể cả
  "Bỏ qua"); tự bật khi CRM còn HĐ nhập từ Lark bằng bản trước (chưa có `larkRef`). HĐ có phiếu thu lập trong CRM → chỉ bổ sung số liệu
  đối chiếu. Không sửa phiếu thu đã xác nhận, không thêm dòng Sổ thu chi trùng, không tạo việc / thông báo (ghi thẳng như lần nhập đầu);
  số tiền từng đợt theo tổng mới (giữ tỷ lệ %). Nhật ký nhập ghi chế độ `refresh`; hoàn tác như mọi lần nhập.
- **Chọn nhầm tệp**: Excel không có cột bắt buộc ở sheet Hợp đồng (Mã HĐ / Tên + Giá trị trước chiết khấu hoặc Tổng sau VAT) hoặc giống
  báo cáo (tên sheet Tổng hợp, Cảnh báo, Đối chiếu…, dòng "KHÔNG DÙNG TỆP NÀY ĐỂ NHẬP") → 1 thông báo "Tệp này không phải tệp nhập theo
  mẫu (có vẻ là báo cáo). Hãy chọn tệp CRM.base của Lark hoặc tải mẫu nhập" (`excelKind`, lỗi `code: 'wrong_file'`), không hiện bảng lỗi.
- Xuất Excel hợp đồng thêm cột: Giá trị HĐ gốc, Phát sinh, Tổng sau phát sinh, Thu thừa, Còn lại ròng + Lark: Giá sau VAT, Giá trị nghiệm
  thu thực tế, Đã thanh toán, Còn lại, Chênh (cột thêm không ảnh hưởng nhập lại tệp).
- Số liệu thật, danh sách cảnh báo cần xử lý nằm trong báo cáo Excel lập riêng từ tệp của khách (`Bao_cao_du_lieu_Lark_CRM.xlsx`) – không
  đưa dữ liệu khách vào repo / gói modul.

## 8. Bộ lọc thời gian (V5.9.1 – modul revenue `public/assets/js/v59/period.js`)

| Trang | Căn cứ | Mặc định | Chế độ |
|---|---|---|---|
| Hợp đồng | ngày ký HĐ (`signDate`); mục riêng "Chưa có ngày ký" | năm hiện tại | Năm (danh sách năm có dữ liệu + Tất cả) · Quý · Tháng · Khoảng ngày |
| Phiếu thu | ngày thu (`receivedDate` – ngày tiền về); chưa có → ngày trên phiếu → ngày lập (ghi rõ trên dòng) | năm hiện tại | như trên + 12 chip T1…T12 (tổng đã thu từng tháng) |

- Trang Hợp đồng: mọi số tổng (Giá trị HĐ – gốc + phát sinh, Đã thu, Còn phải thu / Thu thừa / Còn lại ròng, Quá hạn), chip luồng hồ sơ /
  kế toán, "x hợp đồng chờ anh/chị xử lý", danh sách, bộ lọc trạng thái / Sales, Xuất Excel đều theo bộ lọc. Tuỳ chọn **"Kèm HĐ trước kỳ
  còn công nợ"** (mặc định TẮT; HĐ ký trước kỳ hoặc chưa có ngày ký, còn phải thu > 0, không huỷ / nháp – đánh dấu "trước kỳ"); khi tắt
  hiện dòng nhắc "Còn X đ công nợ của N HĐ trước kỳ – Xem kèm".
- Khối "Công nợ & lịch thu" (V5.8) theo bộ lọc thời gian của trang (ghi rõ kỳ + "ngoài kỳ còn X"), công tắc **"Mọi năm"** để xem toàn bộ.
- Lựa chọn nhớ theo trình duyệt (`localStorage` `goku-p591-contracts` / `goku-p591-receipts`, bọc try/catch).
- Tài chính → Báo cáo đã có lọc năm / quý / tháng; Tiền về / Công nợ là số liệu tại thời điểm hiện tại (dự báo, tuổi nợ) nên không thêm
  lọc năm (modul finance không đổi ở 5.9.1).
