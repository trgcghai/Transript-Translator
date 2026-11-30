# Transcript Translator

Ứng dụng desktop Electron xử lý từng video. Video gốc luôn ở trên máy người dùng; ứng dụng tạo một file MKV mới tại đường dẫn đầu ra đã chọn. Ứng dụng không lưu thư viện media, không lưu transcript video lâu dài và không dùng object storage.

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

## Quy trình xử lý nhiều video trong một thư mục

1. Chọn thư mục. Ứng dụng chỉ quét các file video ở ngay thư mục đó, không đi vào thư mục con, rồi sắp xếp theo tên file và kiểm tra từng video bằng FFprobe. File không đọc được vẫn xuất hiện trong phần đánh giá cùng lý do.
2. Chọn track nguồn, ngôn ngữ đích và xác nhận disclosure riêng cho từng video. Video có phụ đề văn bản được hỗ trợ sẽ dùng phụ đề; các video còn lại có thể dùng track âm thanh nếu có.
3. Chọn một thư mục đầu ra dùng chung. Tên đầu ra được tạo từ tên video và ngôn ngữ đích, theo dạng `ten-video.vietnamese.mkv`.
4. Xem danh sách sẵn sàng trước khi chạy. Video thiếu cấu hình hoặc không thể xử lý sẽ bị bỏ qua. Tên đầu ra trùng nhau hoặc ghi đè file nguồn được đánh dấu không hợp lệ. Nếu đầu ra đã tồn tại, phải xác nhận thay thế riêng cho file đó. Chỉ có thể tiếp tục khi còn ít nhất một video sẵn sàng.
5. Ứng dụng xử lý lần lượt theo thứ tự tên file. Nếu một video lỗi, video tiếp theo vẫn chạy. **Stop processing** hủy video đang chạy, chờ dọn dẹp file tạm, rồi không khởi chạy các video còn lại. File đã hoàn tất vẫn được giữ lại.

FFmpeg và FFprobe chạy trên máy người dùng. File âm thanh và SRT trung gian chỉ nằm trong thư mục tạm của job và được xóa khi xử lý xong. Video gốc không bị sửa. Ứng dụng tạo file đầu ra staging cạnh đích; chỉ thay thế file đã tồn tại sau khi người dùng xác nhận.

## Thư viện tham chiếu và RAG

Khu vực **Reference library** nhận tối đa 10 file mỗi lượt, mỗi file tối đa 25 MiB và tổng lượt tối đa 100 MiB. Hỗ trợ TXT, Markdown, PDF có văn bản và DOCX; PDF scan/OCR chưa được hỗ trợ. File gốc chỉ được giữ trong thư mục tạm khi lập chỉ mục và bị xóa sau khi hoàn tất, lỗi hoặc hủy.

Trước khi tải lên, ứng dụng hiển thị và yêu cầu xác nhận rằng văn bản trích xuất sẽ được gửi tới 9router để trích xuất quan hệ, tạo embedding và được dùng làm ngữ cảnh dịch. Qdrant là nơi lưu duy nhất cho nguồn đã lập chỉ mục, các đoạn văn bản, graph facts, vector và metadata nguồn. Dữ liệu đã lập chỉ mục tồn tại đến khi người dùng xóa nguồn trong thư viện. Tải lại đúng nội dung sẽ được nhận diện là trùng; cùng tên nhưng nội dung khác được lưu như nguồn mới.

Trong mỗi nhóm tối đa 40 cue phụ đề, ứng dụng truy xuất tối đa 4 đoạn văn bản và 4 graph facts từ Qdrant, trong ngân sách 6.000 ký tự. Cue và các đoạn tham chiếu được gửi tới 9router cho bản dịch. Xác nhận riêng cho phụ đề hoặc âm thanh vẫn được yêu cầu trong luồng video. Dịch không dùng tham chiếu khi thư viện trống; lỗi Qdrant khi thư viện có dữ liệu sẽ làm job dịch thất bại thay vì âm thầm bỏ RAG.

PostgreSQL không lưu dữ liệu thư viện tham chiếu. Không có object storage; Qdrant là kho bền vững duy nhất cho dữ liệu suy ra từ các file tham chiếu.

## Cấu hình môi trường

Ứng dụng đọc `.env` từ thư mục gốc khi phát triển và từ thư mục chứa file thực thi khi đóng gói. Không commit thông tin xác thực thật.

| Biến                         | Mục đích                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------- |
| `DATABASE_URL`               | Kết nối PostgreSQL để kiểm tra trạng thái dịch vụ; Stage 3 không lưu dữ liệu |
| `QDRANT_URL`                 | HTTP(S) endpoint Qdrant cho thư viện tham chiếu và kiểm tra kết nối          |
| `QDRANT_API_KEY`             | API key Qdrant nếu instance yêu cầu                                          |
| `QDRANT_COLLECTION`          | Collection tham chiếu; mặc định `transcript_translator_knowledge_v1`         |
| `NINEROUTER_BASE_URL`        | Base URL 9router, kết thúc bằng `/v1`                                        |
| `NINEROUTER_API_KEY`         | API key 9router                                                              |
| `NINEROUTER_MODEL`           | Model dịch cue và trích xuất graph facts                                     |
| `NINEROUTER_EMBEDDING_MODEL` | Model embedding cho thư viện; cần cho lập chỉ mục và RAG                     |
| `NINEROUTER_STT_MODEL`       | Model nhận dạng lời nói, chỉ cần khi xử lý video bằng âm thanh               |
| `NINEROUTER_MODELS_PATH`     | Đường dẫn kiểm tra model; mặc định `/v1/models`                              |

Luồng dịch phụ đề vẫn chạy khi chưa cấu hình `NINEROUTER_STT_MODEL`. Luồng nhận dạng âm thanh yêu cầu biến này; ứng dụng báo lỗi cấu hình nếu thiếu.

Để lập chỉ mục hoặc dùng RAG, cần `QDRANT_URL`, `NINEROUTER_BASE_URL`, `NINEROUTER_API_KEY` và `NINEROUTER_EMBEDDING_MODEL`; graph extraction cần thêm `NINEROUTER_MODEL`. Nếu đổi embedding model, hãy đặt một `QDRANT_COLLECTION` mới và tải lại nguồn. Ứng dụng không tự xóa, di chuyển hoặc ghi đè collection hiện có.

## Lệnh phát triển

```sh
pnpm dev
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

`pnpm build` kiểm tra TypeScript cho Electron và renderer rồi tạo bản build trong `out/`.
