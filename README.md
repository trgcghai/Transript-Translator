# Transcript Translator

Ứng dụng desktop Electron xử lý từng video. Video gốc luôn ở trên máy người dùng; ứng dụng tạo một file MKV mới tại đường dẫn đầu ra đã chọn. Ứng dụng không lưu thư viện media, không lưu transcript video lâu dài và không dùng object storage.

## Yêu cầu

- Node.js 24 và pnpm.
- Cài FFmpeg và FFprobe, đồng thời thêm cả hai vào `PATH`. Kiểm tra bằng `ffmpeg -version` và `ffprobe -version`.
- Cấu hình các dịch vụ trong tab **Connections**; xử lý video bằng âm thanh cần model speech-to-text.

## Tải ứng dụng Windows

Tải bản mới nhất từ [GitHub Releases](https://github.com/trgcghai/Transript-Translator/releases/latest):

- `Transcript-Translator-<version>-Setup-x64.exe`: bộ cài đặt Windows 64-bit.
- `Transcript-Translator-<version>-portable-x64.exe`: bản portable Windows 64-bit, không cần cài đặt.

FFmpeg và FFprobe không được đóng gói kèm ứng dụng; hãy cài riêng và thêm cả hai vào `PATH`. Các bản phát hành ban đầu chưa được ký số, vì vậy Windows có thể hiển thị cảnh báo nhà phát hành không xác định hoặc SmartScreen. Trang release cũng cung cấp ZIP và tarball của mã nguồn tương ứng với tag.

## Chạy ứng dụng

```sh
pnpm install
pnpm dev
```

Mở tab **Connections** để nhập cài đặt Qdrant và 9router. Thay đổi được lưu tự động sau khi nhập; trạng thái **Saved** xác nhận đã lưu. Các giá trị được mã hóa bằng Electron `safeStorage` trong thư mục dữ liệu ứng dụng. Cài đặt bắt đầu để trống và không nhập từ `.env`.

## Quy trình xử lý một video

1. Chọn video. FFprobe đọc metadata của các track phụ đề và âm thanh.
2. Nếu video có track phụ đề văn bản được hỗ trợ, chọn track đó. Ứng dụng gửi văn bản phụ đề tới 9router để dịch; video và âm thanh vẫn ở trên máy.
3. Nếu không có track phụ đề văn bản được hỗ trợ, chọn track âm thanh và ngôn ngữ nói. Trước khi xử lý, xác nhận gửi âm thanh đã chọn tới 9router để nhận dạng. File MP3 tạm được xóa ngay khi yêu cầu nhận dạng kết thúc, kể cả khi lỗi hoặc bị hủy.
4. Chọn ngôn ngữ đích (mặc định là tiếng Việt) và nơi lưu kết quả. Ứng dụng tạo MKV mới có phụ đề đã dịch. Với luồng nhận dạng âm thanh, kết quả có cả transcript ngôn ngữ gốc và phụ đề đã dịch dưới dạng các track có thể bật/tắt.
5. Khi xử lý hoàn tất hoặc thất bại, hộp thoại kết quả hiển thị thông báo hoặc nhật ký lỗi; nếu thành công, có thể mở thư mục đầu ra. Thiết lập video được xóa sau mỗi kết quả.

## Quy trình xử lý nhiều video trong một thư mục

1. Chọn thư mục hoặc thả một thư mục vào vùng trống của batch. Ứng dụng chỉ quét các file video ở ngay thư mục đó, không đi vào thư mục con, rồi sắp xếp theo tên file và kiểm tra từng video bằng FFprobe. File không đọc được vẫn xuất hiện trong phần đánh giá cùng lý do.
2. Chọn track nguồn, ngôn ngữ đích (mặc định là tiếng Việt) và xác nhận disclosure riêng cho từng video. Video có phụ đề văn bản được hỗ trợ sẽ dùng phụ đề; các video còn lại có thể dùng track âm thanh nếu có.
3. Chọn một thư mục đầu ra dùng chung. Tên đầu ra được tạo từ tên video và ngôn ngữ đích, theo dạng `ten-video.vietnamese.mkv`.
4. Xem danh sách sẵn sàng trước khi chạy. Dùng **Remove** để loại video không muốn xử lý. Video thiếu cấu hình hoặc không thể xử lý sẽ bị bỏ qua. Tên đầu ra trùng nhau hoặc ghi đè file nguồn được đánh dấu không hợp lệ. Nếu đầu ra đã tồn tại, phải xác nhận thay thế riêng cho file đó. Chỉ có thể tiếp tục khi còn ít nhất một video sẵn sàng.
5. Ứng dụng xử lý lần lượt theo thứ tự tên file. Nếu một video lỗi, video tiếp theo vẫn chạy. **Stop processing** hủy video đang chạy, chờ dọn dẹp file tạm, rồi không khởi chạy các video còn lại. File đã hoàn tất vẫn được giữ lại.
6. Khi kết thúc, hộp thoại kết quả tóm tắt các video thành công/thất bại và hiển thị nhật ký lỗi; nếu có đầu ra thành công, có thể mở thư mục kết quả.

FFmpeg và FFprobe chạy trên máy người dùng. File âm thanh và SRT trung gian chỉ nằm trong thư mục tạm của job và được xóa khi xử lý xong. Video gốc không bị sửa. Ứng dụng tạo file đầu ra staging cạnh đích; chỉ thay thế file đã tồn tại sau khi người dùng xác nhận.

## Thư viện tham chiếu và RAG

Khu vực **Reference library** nhận tối đa 10 file mỗi lượt, mỗi file tối đa 25 MiB và tổng lượt tối đa 100 MiB. Hỗ trợ TXT, Markdown, PDF có văn bản và DOCX; PDF scan/OCR chưa được hỗ trợ. File gốc chỉ được giữ trong thư mục tạm khi lập chỉ mục và bị xóa sau khi hoàn tất, lỗi hoặc hủy.

Trước khi tải lên, ứng dụng hiển thị và yêu cầu xác nhận rằng văn bản trích xuất sẽ được gửi tới 9router để trích xuất quan hệ, tạo embedding và được dùng làm ngữ cảnh dịch. Qdrant là nơi lưu duy nhất cho nguồn đã lập chỉ mục, các đoạn văn bản, graph facts, vector và metadata nguồn. Dữ liệu đã lập chỉ mục tồn tại đến khi người dùng xóa nguồn trong thư viện. Tải lại đúng nội dung sẽ được nhận diện là trùng; cùng tên nhưng nội dung khác được lưu như nguồn mới.

Trong mỗi nhóm tối đa 40 cue phụ đề, ứng dụng truy xuất tối đa 4 đoạn văn bản và 4 graph facts từ Qdrant, trong ngân sách 6.000 ký tự. Cue và các đoạn tham chiếu được gửi tới 9router cho bản dịch. Xác nhận riêng cho phụ đề hoặc âm thanh vẫn được yêu cầu trong luồng video. Dịch không dùng tham chiếu khi thư viện trống; lỗi Qdrant khi thư viện có dữ liệu sẽ làm job dịch thất bại thay vì âm thầm bỏ RAG.

## Cấu hình kết nối

Trong tab **Connections**, nhập Qdrant URL/API key/collection và 9router base URL/API key cùng các model dịch, speech-to-text và embedding. Models check path mặc định là `/v1/models`; collection Qdrant mặc định là `transcript_translator_knowledge_v1`. Dùng **Check all** để xác minh các giá trị hiện tại.

Dịch phụ đề không cần cấu hình model speech-to-text; xử lý video bằng âm thanh thì cần model đó. Lập chỉ mục và RAG cần Qdrant cùng model embedding; graph extraction cần thêm model dịch.

FFmpeg và FFprobe đều phải được cài đặt và có trên `PATH`. Tab **Connections** hiển thị trạng thái của cả hai và có nút mở trang tải FFmpeg chính thức khi thiếu một trong hai. Giá trị `.env` cũ không được nhập; hãy điền lại các cài đặt trong ứng dụng.

## Lệnh phát triển

```sh
pnpm dev
pnpm typecheck
pnpm lint
pnpm test
pnpm test:e2e
pnpm build
```

`pnpm build` kiểm tra TypeScript cho Electron và renderer rồi tạo bản build trong `out/`.
`pnpm test:e2e` build ứng dụng và chạy E2E Playwright cục bộ; cần FFmpeg và FFprobe trên `PATH`, không cần thông tin đăng nhập dịch vụ thật.
