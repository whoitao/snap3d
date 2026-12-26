package content

import (
	"bytes"
	"crypto/rand"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

var imageMIMEExtensions = map[string]string{
	"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg",
}

var imageExtensionMIMEs = map[string]string{
	"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp", "svg": "image/svg+xml",
}

// StorageClient 复刻 packages/db/storage.ts 的 Supabase REST 行为。
type StorageClient struct {
	BaseURL     string
	ServiceKey  string
	Bucket      string
	ModelBucket string
	HTTPClient  *http.Client
	Now         func() time.Time
}

func NewStorageClient(baseURL, serviceKey, bucket string) *StorageClient {
	return &StorageClient{BaseURL: strings.TrimRight(baseURL, "/"), ServiceKey: serviceKey, Bucket: bucket, Now: time.Now}
}

func (s *StorageClient) client() *http.Client {
	if s.HTTPClient != nil {
		return s.HTTPClient
	}
	return &http.Client{Timeout: 30 * time.Second}
}

func (s *StorageClient) request(method, path, contentType string, body []byte, upsert bool) error {
	return s.requestBucket(method, s.Bucket, path, contentType, body, upsert)
}

func (s *StorageClient) requestBucket(method, bucket, path, contentType string, body []byte, upsert bool) error {
	req, err := http.NewRequest(method, s.BaseURL+"/storage/v1/object/"+bucket+"/"+path, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+s.ServiceKey)
	req.Header.Set("apikey", s.ServiceKey)
	req.Header.Set("Content-Type", contentType)
	if upsert {
		req.Header.Set("x-upsert", "true")
	}
	resp, err := s.client().Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		message, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("storage status %d: %s", resp.StatusCode, string(message))
	}
	return nil
}

func randomUUID() (string, error) {
	value := make([]byte, 16)
	if _, err := rand.Read(value); err != nil {
		return "", err
	}
	value[6] = (value[6] & 0x0f) | 0x40
	value[8] = (value[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x", value[0:4], value[4:6], value[6:8], value[8:10], value[10:16]), nil
}

// UploadPublicImage 返回可持久化的相对路径；超过大小或未配置时返回错误。
func (s *StorageClient) UploadPublicImage(category string, data []byte, contentType string, maxBytes int) (string, error) {
	extension, ok := imageMIMEExtensions[contentType]
	if !ok {
		return "", fmt.Errorf("unsupported image MIME type: %s", contentType)
	}
	if len(data) == 0 {
		return "", fmt.Errorf("empty file")
	}
	if len(data) > maxBytes {
		return "", fmt.Errorf("image exceeds %d bytes", maxBytes)
	}
	if s.BaseURL == "" || s.ServiceKey == "" || s.Bucket == "" {
		return "", fmt.Errorf("storage is not configured")
	}
	id, err := randomUUID()
	if err != nil {
		return "", err
	}
	now := time.Now()
	if s.Now != nil {
		now = s.Now()
	}
	path := fmt.Sprintf("%s/uploads/%s/%s.%s", category, now.UTC().Format("2006-01-02"), id, extension)
	return path, s.request(http.MethodPost, path, contentType, data, true)
}

// RemovePublicImage 只删除对应分类 uploads 下的对象，避免误删其他资源。
func (s *StorageClient) RemovePublicImage(path, category string) error {
	path = strings.TrimSpace(path)
	if path == "" || strings.HasPrefix(path, "data:") || !strings.HasPrefix(path, category+"/uploads/") {
		return nil
	}
	extension := ""
	if index := strings.LastIndex(path, "."); index >= 0 {
		extension = strings.ToLower(path[index+1:])
	}
	contentType := imageExtensionMIMEs[extension]
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	return s.request(http.MethodDelete, path, contentType, nil, false)
}

func (s *StorageClient) UploadProjectCover(projectID string, data []byte, contentType string) (string, error) {
	extension, ok := imageMIMEExtensions[contentType]
	if !ok || contentType == "image/svg+xml" || len(data) == 0 || len(data) > 4*1024*1024 {
		return "", fmt.Errorf("invalid project cover")
	}
	id, err := randomUUID()
	if err != nil {
		return "", err
	}
	now := time.Now()
	if s.Now != nil {
		now = s.Now()
	}
	path := fmt.Sprintf("covers/projects/%s/uploads/%s/%s.%s", projectID, now.UTC().Format("2006-01-02"), id, extension)
	return path, s.request(http.MethodPost, path, contentType, data, true)
}

func (s *StorageClient) RemoveProjectCover(path string) error {
	path = strings.TrimSpace(strings.SplitN(path, "?", 2)[0])
	if !strings.HasPrefix(path, "covers/projects/") || strings.Contains(path, "..") {
		return nil
	}
	return s.request(http.MethodDelete, path, "application/octet-stream", nil, false)
}

var modelMIMEExtensions = map[string]string{"glb": "model/gltf-binary", "gltf": "model/gltf+json", "obj": "text/plain", "stl": "model/stl"}

// MaxModelUploadBytes 与 @snap3d/shared 的 MODEL_UPLOAD_MAX_BYTES 保持一致：
// 受托管平台请求体上限约束（Vercel Function 为 4.5 MB），4 MB 留出 multipart 开销余量。
const MaxModelUploadBytes = 4 << 20

func (s *StorageClient) uploadModel(path, format string, data []byte) (string, error) {
	contentType := modelMIMEExtensions[format]
	if contentType == "" || len(data) == 0 || len(data) > MaxModelUploadBytes {
		return "", fmt.Errorf("invalid model upload")
	}
	if s.BaseURL == "" || s.ServiceKey == "" {
		return "", fmt.Errorf("storage is not configured")
	}
	bucket := s.ModelBucket
	if bucket == "" {
		bucket = "project-models"
	}
	return path, s.requestBucket(http.MethodPost, bucket, path, contentType, data, true)
}

func (s *StorageClient) UploadProjectModel(projectID string, data []byte, format string) (string, error) {
	id, err := randomUUID()
	if err != nil {
		return "", err
	}
	return s.uploadModel(fmt.Sprintf("models/projects/%s/%s.%s", projectID, id, format), format, data)
}

func (s *StorageClient) UploadAssetModel(data []byte, format string) (string, error) {
	id, err := randomUUID()
	if err != nil {
		return "", err
	}
	return s.uploadModel(fmt.Sprintf("models/assets/%s.%s", id, format), format, data)
}

func (s *StorageClient) RemoveModel(path string) error {
	path = strings.TrimSpace(path)
	if !strings.HasPrefix(path, "models/") || strings.Contains(path, "..") {
		return nil
	}
	bucket := s.ModelBucket
	if bucket == "" {
		bucket = "project-models"
	}
	return s.requestBucket(http.MethodDelete, bucket, path, "application/octet-stream", nil, false)
}
