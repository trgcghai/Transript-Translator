# Thiết kế Husky, lint-staged và React Doctor

## Mục tiêu

Thêm kiểm tra tự động cho dự án Electron + React + TypeScript bằng pnpm: lint/format các tệp được stage trước commit và chạy React Doctor trong GitHub Actions.

## Hook pre-commit

- Cài `husky` và `lint-staged` dưới dạng dev dependencies, khóa phiên bản trong `pnpm-lock.yaml`.
- Thêm script `prepare` để đăng ký Husky và hook `.husky/pre-commit` gọi `pnpm exec lint-staged`.
- Cấu hình lint-staged chạy ESLint autofix rồi Prettier trên các tệp JS/TS; chạy Prettier trên JSON, CSS, HTML, Markdown và YAML đã stage.
- Hook chỉ xử lý tệp đã stage, không chạy toàn bộ project.

## React Doctor trong GitHub Actions

- Dùng lệnh chính thức `react-doctor ci install` để tạo workflow `.github/workflows/react-doctor.yml`.
- Chạy trên pull request, dùng scope `changed` để tập trung vào chẩn đoán mới trong thay đổi.
- Đặt `blocking: error`; warning không làm thất bại workflow.
- Bật summary comment và inline review comments; chỉ cấp `contents: read`, `issues: write`, và `pull-requests: write`, không cấp `statuses: write`.
- Không thêm React Doctor vào pre-commit hook.

## Kiểm chứng

- Cài dependency bằng `pnpm install`, xác nhận scripts và hook được cấu hình.
- Chạy lint-staged trên các tệp đã stage có thay đổi định dạng/lint để xác nhận chúng được xử lý; không stage hàng loạt các tệp workspace.
- Chạy React Doctor workflow generator và xác nhận workflow có trigger, blocking level, scope, reporting và permissions như thiết kế.
- Chạy `pnpm lint`, `pnpm build`, và kiểm tra format trên các tệp cấu hình đã sửa.

## Ngoài phạm vi

- Chạy React Doctor cục bộ hoặc trong pre-commit.
- Tạo workflow CI ngoài GitHub Actions.
- Tự sửa các cảnh báo React Doctor trong code ứng dụng.
- Cấp quyền ghi commit status hoặc đổi cấu hình branch protection.
