# Transcript Translator

## Ý tưởng

Transcript Translator là desktop app xây dựng bằng Electron và React. Electron cung cấp cửa sổ desktop, truy cập hệ thống và điều phối quy trình bằng Node.js; React xây dựng giao diện người dùng. Ứng dụng dùng FFmpeg để kiểm tra và xử lý track phụ đề, kết nối PostgreSQL và Qdrant để quản lý thư viện tri thức, đồng thời gọi 9router khi cần nhận dạng lời nói hoặc dịch nội dung.

## Kiến trúc

- **Desktop app (Electron + React):** React xây dựng giao diện; Electron và Node.js điều phối toàn bộ quy trình, chạy FFmpeg trên máy người dùng, quản lý công việc, kết nối trực tiếp với PostgreSQL và Qdrant, đồng thời gọi 9router.
- **PostgreSQL:** lưu dữ liệu ứng dụng, tài liệu tham chiếu, metadata và các node/quan hệ của knowledge graph.
- **Qdrant:** lưu embedding của các đoạn tài liệu và ví dụ dịch để tìm kiếm ngữ nghĩa.
- **9router:** là API AI bên ngoài nhận yêu cầu nhận dạng lời nói hoặc dịch, kèm ngữ cảnh được truy xuất từ PostgreSQL và Qdrant.

## Cách sử dụng

Người dùng chọn một trong hai chế độ:

- **Video đơn lẻ:** chọn một file video để xử lý.
- **Xử lý hàng loạt:** chọn một thư mục chứa nhiều video.

Sau đó, người dùng chọn ngôn ngữ đích và thư mục lưu kết quả.

Người dùng cũng có thể thêm tài liệu tham chiếu vào thư viện tri thức của ứng dụng. Các tài liệu này được lưu để dùng lại trong những lần dịch sau.

### Phạm vi Stage 1

Stage 1 xử lý một video có sẵn phụ đề dạng văn bản. Người dùng chọn video, track phụ đề và ngôn ngữ đích; ứng dụng tạo một file MKV mới có track phụ đề đã dịch. Stage này chưa hỗ trợ thư mục hàng loạt, video không có phụ đề, phụ đề dạng ảnh (PGS/VobSub), hoặc RAG. Video và âm thanh được xử lý trên máy người dùng; chỉ văn bản phụ đề được gửi tới 9router.

Trước khi chạy ứng dụng, cài FFmpeg và FFprobe trên máy, đồng thời thêm cả hai vào `PATH`. Kiểm tra bằng `ffmpeg -version` và `ffprobe -version`. Ứng dụng không tải hoặc cài hai công cụ này thay người dùng.

## Thư viện tri thức hỗ trợ dịch

Ứng dụng lưu knowledge graph trong PostgreSQL và dùng Qdrant để tìm kiếm ngữ nghĩa trên các tài liệu tham chiếu. Các thông tin liên quan được kết hợp rồi cung cấp làm ngữ cảnh cho AI khi dịch, giúp bản dịch nhất quán với cách xưng hô, thuật ngữ và ngữ cảnh mong muốn.

Tài liệu tham chiếu có thể bao gồm:

- Quy tắc về cách xưng hô, văn phong hoặc thuật ngữ.
- Tài liệu giải thích bối cảnh, nhân vật hoặc nội dung chuyên ngành.
- Glossary hoặc hướng dẫn cách dịch.
- Ví dụ dịch song ngữ có cả ngôn ngữ gốc và ngôn ngữ đích.

Người dùng có thể bổ sung tài liệu vào thư viện để tái sử dụng cho các dự án hoặc lần dịch tiếp theo.

## Luồng xử lý

Với từng video, ứng dụng:

1. Dùng FFmpeg kiểm tra các track phụ đề có sẵn.
2. Nếu có phụ đề, trích xuất track phù hợp để làm văn bản nguồn.
3. Nếu không có phụ đề, tạo bản chép lời và mốc thời gian bằng 9router.
4. Truy vấn Qdrant để tìm các đoạn tham chiếu liên quan, rồi lấy nội dung và quan hệ tương ứng từ PostgreSQL.
5. Desktop app gửi nội dung phụ đề nguồn cùng ngữ cảnh tham chiếu đến API AI để dịch sang ngôn ngữ đích.
6. Dùng FFmpeg ghép phụ đề đã dịch vào video đầu ra thành một track riêng, để người xem có thể chọn bật hoặc tắt trong trình phát. Phụ đề không bị đốt trực tiếp lên hình ảnh.
7. Lưu video đầu ra vào thư mục người dùng đã chọn.

Trong Stage 1, các bước nhận dạng lời nói ở bước 3 và truy xuất RAG ở bước 4 chưa chạy; nếu video không có track phụ đề dạng văn bản phù hợp, ứng dụng báo rõ và dừng xử lý.

## Xử lý hàng loạt

Ở chế độ thư mục, ứng dụng áp dụng cùng luồng xử lý cho từng video và lưu các kết quả vào nơi nhận đã chọn. Nếu một video gặp lỗi, ứng dụng ghi nhận video đó và lý do lỗi, rồi tiếp tục xử lý các video còn lại. Cuối lượt chạy, người dùng xem được danh sách kết quả thành công và thất bại.

## Tích hợp AI

Các tác vụ nhận dạng lời nói và dịch thuật được thực hiện qua 9router do desktop app gọi trực tiếp. Ứng dụng cần cho phép cấu hình thông tin kết nối 9router và thông báo rõ khi video hoặc nội dung âm thanh/phụ đề được gửi đến dịch vụ đó. Tài liệu tham chiếu được dùng để bổ sung ngữ cảnh cho tác vụ dịch.

## Cấu hình kết nối dịch vụ

Ứng dụng đọc cấu hình từ file `.env`. Khi phát triển, đặt file ở thư mục gốc dự án; với bản đóng gói, đặt `.env` cạnh file thực thi của ứng dụng. Tạo file từ mẫu bằng lệnh `Copy-Item .env.example .env` trong PowerShell hoặc `cp .env.example .env` trên macOS/Linux, rồi điền thông tin hạ tầng của bạn.

Các biến môi trường:

| Biến                     | Mục đích                                                           |
| ------------------------ | ------------------------------------------------------------------ |
| `DATABASE_URL`           | Connection string PostgreSQL, dạng `postgresql://...`              |
| `QDRANT_URL`             | URL HTTP(S) của Qdrant                                             |
| `QDRANT_API_KEY`         | API key Qdrant nếu instance yêu cầu                                |
| `NINEROUTER_BASE_URL`    | Base URL của API 9router, kết thúc bằng `/v1`                      |
| `NINEROUTER_API_KEY`     | API key 9router                                                    |
| `NINEROUTER_MODEL`       | Model dùng cho các tác vụ AI sau này                               |
| `NINEROUTER_MODELS_PATH` | Tuỳ chọn, đường dẫn endpoint kiểm tra model; mặc định `/v1/models` |

Màn hình chính có nút **Check connections** để kiểm tra PostgreSQL bằng `SELECT 1`, Qdrant bằng yêu cầu liệt kê collection chỉ đọc, và 9router bằng GET có xác thực tới endpoint models. Mặc định endpoint là `/v1/models`; nếu dịch vụ của bạn dùng đường dẫn khác, đặt `NINEROUTER_MODELS_PATH`. Các client và thông tin xác thực chỉ tồn tại trong Electron main process; giao diện chỉ nhận trạng thái đã lọc.

## Kết quả mong muốn

- Video đầu ra giữ nguyên hình ảnh và âm thanh, có thêm track phụ đề dịch có thể lựa chọn.
- Người dùng chọn được video đơn hoặc xử lý cả thư mục.
- Người dùng chủ động chọn thư mục lưu kết quả.
- Lỗi xử lý được báo rõ theo từng video, không làm dừng toàn bộ lượt xử lý hàng loạt.
