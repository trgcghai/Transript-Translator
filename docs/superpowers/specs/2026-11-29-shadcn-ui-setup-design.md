# Thiết kế tích hợp shadcn/ui

## Mục tiêu

Thiết lập shadcn/ui trong renderer Electron-Vite hiện có để có thể dùng toàn bộ component chính thức, với preset được chỉ định và API Radix.

## Nền tảng và cấu hình

- Giữ nguyên Electron-Vite, React và TypeScript; không thay bằng template Vite độc lập.
- Cài Tailwind CSS v4 trong renderer và tích hợp plugin Tailwind vào cấu hình renderer hiện hữu.
- Khởi tạo shadcn bằng CLI và preset `b3YQPvPwyf`; đã xác minh preset dùng Nova, zinc/cyan, Lucide, Noto Sans và Geist.
- Chọn Radix làm primitive base trong CLI vì preset code không khóa base.
- Giữ import alias `@renderer` hiện có; cấu hình alias component, UI, utils, lib và hooks tương ứng với `src/renderer/src`.
- Đặt `components.json` ở root. Dùng `src/renderer/src/assets/main.css` làm CSS đầu vào Tailwind/token và giữ các quy tắc layout hiện có.

## Component library và toast

- Thêm toàn bộ component trong registry chính thức bằng `shadcn add --all`.
- Để CLI quản lý dependencies cần thiết và cấu hình icon bằng Lucide.
- Dùng Sonner cho toast; đặt `<Toaster />` ở root của renderer để có thể gửi toast mà không cần thay đổi app shell sau này.
- Giữ nguyên màn hình chào hiện tại; bật dark theme để hợp với giao diện desktop hiện có. Không thêm giao diện nghiệp vụ.

## Phạm vi an toàn

Chỉ thay đổi cấu hình build phía renderer, CSS/alias, package dependencies và component files. Không thay đổi Electron main/preload, IPC, quyền renderer hay chức năng xử lý video.

## Kiểm chứng

- Dùng `shadcn info --json` xác nhận base Radix, preset, Lucide, Tailwind v4, aliases và resolved paths.
- Rà các component và dependencies được CLI thêm, xác nhận Sonner được gắn vào root renderer.
- Chạy ESLint, TypeScript checks, Electron production build, và Prettier trên các file cấu hình chính.
- Không thêm test framework cho thư viện component; app phải tiếp tục build và màn hình khởi động phải được bảo toàn.

## Ngoài phạm vi

- Tạo layout/flow dịch video hoặc thay đổi welcome screen.
- Thêm component từ community registry.
- Tích hợp theme switcher hay persistence cho theme.
- Chỉnh sửa Electron main/preload hoặc thiết kế lại quyền IPC.
