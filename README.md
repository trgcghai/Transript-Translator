# Transcript Translator

Ứng dụng desktop Electron xử lý từng video. Video gốc luôn ở trên máy người dùng; ứng dụng tạo một file MKV mới tại đường dẫn đầu ra đã chọn. Ứng dụng không lưu thư viện media, không lưu transcript lâu dài và không dùng object storage.

## Yêu cầu

- Node.js 24 và pnpm.
- Cài FFmpeg và FFprobe, đồng thời thêm cả hai vào `PATH`. Kiểm tra bằng `ffmpeg -version` và `ffprobe -version`.
- Cấu hình 9router để dịch; xử lý video bằng âm thanh cần thêm model speech-to-text.

## Chạy ứng dụng

```sh
pnpm install
cp .env.example .env
pnpm dev
```

Trên PowerShell, tạo file cấu hình bằng `Copy-Item .env.example .env`. Điền thông tin dịch vụ của bạn vào `.env` trước khi chạy ứng dụng.

## Quy trình xử lý một video

1. Chọn video. FFprobe đọc metadata của các track phụ đề và âm thanh.
2. Nếu video có track phụ đề văn bản được hỗ trợ, chọn track đó. Ứng dụng gửi văn bản phụ đề tới 9router để dịch; video và âm thanh vẫn ở trên máy.
3. Nếu không có track phụ đề văn bản được hỗ trợ, chọn track âm thanh và ngôn ngữ nói. Trước khi xử lý, xác nhận gửi âm thanh đã chọn tới 9router để nhận dạng. File MP3 tạm được xóa ngay khi yêu cầu nhận dạng kết thúc, kể cả khi lỗi hoặc bị hủy.
4. Chọn ngôn ngữ đích và nơi lưu kết quả. Ứng dụng tạo MKV mới có phụ đề đã dịch. Với luồng nhận dạng âm thanh, kết quả có cả transcript ngôn ngữ gốc và phụ đề đã dịch dưới dạng các track có thể bật/tắt.

FFmpeg và FFprobe chạy trên máy người dùng. File âm thanh và SRT trung gian chỉ nằm trong thư mục tạm của job và được xóa khi xử lý xong. Video gốc không bị sửa. Ứng dụng tạo file đầu ra staging cạnh đích; chỉ thay thế file đã tồn tại sau khi người dùng xác nhận.

Hiện tại ứng dụng xử lý một file mỗi lượt. Chưa có xử lý hàng loạt, RAG, lưu transcript lâu dài hoặc object storage. PostgreSQL và Qdrant hiện được kiểm tra qua nút **Check connections**; luồng dịch video chưa ghi hoặc truy xuất dữ liệu từ hai dịch vụ này.

## Cấu hình môi trường

Ứng dụng đọc `.env` từ thư mục gốc khi phát triển và từ thư mục chứa file thực thi khi đóng gói. Không commit thông tin xác thực thật.

| Biến                     | Mục đích                                                       |
| ------------------------ | -------------------------------------------------------------- |
| `DATABASE_URL`           | Kết nối PostgreSQL để kiểm tra trạng thái dịch vụ              |
| `QDRANT_URL`             | HTTP(S) endpoint Qdrant để kiểm tra trạng thái dịch vụ         |
| `QDRANT_API_KEY`         | API key Qdrant nếu instance yêu cầu                            |
| `NINEROUTER_BASE_URL`    | Base URL 9router, kết thúc bằng `/v1`                          |
| `NINEROUTER_API_KEY`     | API key 9router                                                |
| `NINEROUTER_MODEL`       | Model dịch các cue phụ đề                                      |
| `NINEROUTER_STT_MODEL`   | Model nhận dạng lời nói, chỉ cần khi xử lý video bằng âm thanh |
| `NINEROUTER_MODELS_PATH` | Đường dẫn kiểm tra model; mặc định `/v1/models`                |

Luồng dịch phụ đề vẫn chạy khi chưa cấu hình `NINEROUTER_STT_MODEL`. Luồng nhận dạng âm thanh yêu cầu biến này; ứng dụng báo lỗi cấu hình nếu thiếu.

## Lệnh phát triển

```sh
pnpm dev
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

`pnpm build` kiểm tra TypeScript cho Electron và renderer rồi tạo bản build trong `out/`.
