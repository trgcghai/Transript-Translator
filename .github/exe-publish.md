# Bản cài đặt Windows cho Transript-Translator (GitHub Actions + GitHub Releases)

Mỗi lần có commit mới trên `main` (hoặc bấm **Run workflow** trên `main`), workflow **Windows EXE Release** tự động biên dịch ứng dụng Transript-Translator thành file cài đặt `Transript-Translator-Setup.exe` trực tiếp trên GitHub Actions và **tạo 1 GitHub Release mới riêng biệt** theo dạng `v<version>-build.<run_number>` (đánh dấu `Latest`, lưu đầy đủ lịch sử các bản build).

## Tải file `.exe`

- **Link cố định luôn tải bản mới nhất:**
  `https://github.com/trgcghai/Transript-Translator/releases/latest/download/Transript-Translator-Setup.exe`
- **Checksum SHA-256 bản mới nhất:**
  `https://github.com/trgcghai/Transript-Translator/releases/latest/download/Transript-Translator-Setup.exe.sha256`
- **Lịch sử tất cả các bản build:** `GitHub → Releases`

## Ký phát hành (Code Signing) – Tùy chọn

Windows không bắt buộc file `.exe` phải được ký số để cài đặt hoặc chạy. Tuy nhiên, nếu muốn xác minh publisher và tăng độ tin cậy của ứng dụng, nên sử dụng Code Signing Certificate.

**Nếu chưa có certificate:**

- Workflow vẫn build và publish file `.exe` bình thường.
- Windows có thể hiển thị cảnh báo Microsoft Defender SmartScreen khi người dùng tải hoặc chạy ứng dụng.
- Có thể cung cấp SHA-256 checksum để người dùng kiểm tra tính toàn vẹn của file.

**Nếu có Code Signing Certificate:**

Sử dụng certificate từ CA uy tín và thêm các GitHub Repository Secrets (`Settings → Secrets and variables → Actions → Secrets`):

- `WINDOWS_CERTIFICATE_BASE64`: chuỗi Base64 của file certificate `.pfx`.
- `WINDOWS_CERTIFICATE_PASSWORD`: mật khẩu certificate.

Workflow sẽ giải mã certificate, ký file `.exe` bằng Authenticode với SHA-256 và timestamp trước khi publish lên GitHub Releases.

Lưu ý: Code signing giúp xác minh publisher và tính toàn vẹn của ứng dụng, nhưng không đảm bảo loại bỏ hoàn toàn cảnh báo SmartScreen.

## Cấu hình môi trường (Environment Variables)

Ứng dụng sử dụng các biến môi trường sau để kết nối đến PostgreSQL, Qdrant và 9router API.

### PostgreSQL

- `DATABASE_URL`: PostgreSQL connection string.

### Qdrant

- `QDRANT_URL`: Qdrant HTTP endpoint.
- `QDRANT_API_KEY`: API key (tùy chọn).
- `QDRANT_COLLECTION`: Tên collection sử dụng cho Stage 3 reference library (mặc định: `transcript_translator_knowledge_v1`).

### 9router API

- `NINEROUTER_BASE_URL`: Base URL của 9router OpenAI-compatible API.
- `NINEROUTER_API_KEY`: API key xác thực.
- `NINEROUTER_MODEL`: Model sử dụng cho xử lý nội dung.
- `NINEROUTER_EMBEDDING_MODEL`: Embedding model, chỉ bắt buộc khi sử dụng Stage 3 reference-library embeddings.
- `NINEROUTER_STT_MODEL`: Speech-to-text model, chỉ bắt buộc khi xử lý video không có phụ đề văn bản được hỗ trợ.
- `NINEROUTER_MODELS_PATH`: Đường dẫn kiểm tra danh sách models (mặc định: `/v1/models`).
