# Thiết kế khởi tạo Electron cho Transcript Translator

## Mục tiêu

Khởi tạo bộ khung desktop chạy được cho Transcript Translator bằng Electron, React và TypeScript. Phạm vi hiện tại chỉ là nền tảng ứng dụng; chưa triển khai xử lý video hay kết nối dịch vụ.

## Quyết định công nghệ

Chọn `electron-vite` để phát triển và build ba phần riêng biệt: Electron main, preload và React renderer. So với Electron Forge + Vite, lựa chọn này ít cấu hình hơn cho bộ khung ban đầu; so với ghép Vite thủ công, nó giảm công việc tự quản lý cấu hình Electron. Quy trình đóng gói/cài đặt sẽ được quyết định khi dự án cần phân phối.

## Cấu trúc và bảo mật

- `src/main`: vòng đời ứng dụng và tạo cửa sổ Electron.
- `src/preload`: ranh giới API có kiểu giữa Electron và renderer; chỉ thêm API khi có nhu cầu cụ thể.
- `src/renderer`: giao diện React/TypeScript, bắt đầu bằng màn hình chào tối giản mang tên Transcript Translator.
- Bật `contextIsolation`, tắt `nodeIntegration`, và không cho renderer truy cập Node.js trực tiếp.
- Không cấu hình IPC, quyền hệ thống, lưu trữ secrets, FFmpeg, PostgreSQL, Qdrant hoặc 9router trong bộ khung này.

## Lệnh và kiểm chứng

Dùng pnpm làm package manager; scripts trong `package.json` phải hỗ trợ chạy chế độ phát triển, build, và kiểm tra TypeScript phù hợp với template. Bộ khung được xem là đạt khi `pnpm install` cài dependencies, `pnpm dev` mở cửa sổ Electron hiển thị giao diện React, và `pnpm build` hoàn tất thành công. Không thêm test framework cho ứng dụng chưa có nghiệp vụ; các tính năng sau sẽ thêm test tập trung theo hành vi.

## Ngoài phạm vi

- Chọn hoặc xử lý file video, phụ đề và FFmpeg.
- Kết nối database/vector store hay API AI, cấu hình secrets.
- Giao diện xử lý tác vụ hoàn chỉnh.
- Đóng gói cài đặt và phát hành.
