package projects

import (
	"errors"
	"fmt"
	"io"
	mimeMultipart "mime/multipart"
	"net/http"
	"path/filepath"
	"strings"
	"time"
	"unicode"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/content"
	modelparser "github.com/whoitao/snap3d/apps/goapi/internal/model"
	"github.com/whoitao/snap3d/apps/goapi/internal/response"
)

type uploadForm struct {
	Data        []byte
	Filename    string
	ContentType string
	File        *mimeMultipart.FileHeader
}

func multipart(c *gin.Context) (*uploadForm, *BodyError) {
	if err := c.Request.ParseMultipartForm(26 * 1024 * 1024); err != nil || c.Request.MultipartForm == nil {
		return nil, bodyError("请求必须是 multipart/form-data", nil)
	}
	form := c.Request.MultipartForm
	defer func() { _ = form.RemoveAll() }()
	result := &uploadForm{}
	files := form.File["file"]
	if len(files) == 0 {
		return result, nil
	}
	result.File = files[0]
	result.Filename = files[0].Filename
	result.ContentType = files[0].Header.Get("Content-Type")
	file, err := files[0].Open()
	if err != nil {
		return nil, bodyError("请求必须是 multipart/form-data", nil)
	}
	defer file.Close()
	result.Data, err = io.ReadAll(file)
	if err != nil {
		return nil, bodyError("请求必须是 multipart/form-data", nil)
	}
	return result, nil
}

func (h *Handler) ownedUploadProject(c *gin.Context, projectID string) bool {
	if !uuidPattern.MatchString(projectID) {
		h.failBody(c, fieldError("projectId", "缺少合法的 projectId"))
		return false
	}
	project, err := h.store.FindMeta(c.Request.Context(), projectID, h.user(c).ID)
	if err != nil {
		internal(c, h.now, err)
		return false
	}
	if project != nil {
		return true
	}
	exists, err := h.store.Exists(c.Request.Context(), projectID)
	if err != nil {
		internal(c, h.now, err)
		return false
	}
	if exists {
		fail(c, h.now, http.StatusForbidden, response.CodeForbidden, "", nil, nil)
	} else {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
	}
	return false
}

func quotaFields(usage Usage) map[string]string {
	return map[string]string{"usedFiles": fmt.Sprint(usage.Count), "limitFiles": fmt.Sprint(usage.MaxFiles), "usedBytes": fmt.Sprint(usage.Bytes), "limitBytes": fmt.Sprint(usage.MaxBytes)}
}

func (h *Handler) uploadTexture(c *gin.Context) {
	form, bodyErr := multipart(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	projectID := strings.TrimSpace(c.Request.FormValue("projectId"))
	if !h.ownedUploadProject(c, projectID) {
		return
	}
	if form.File == nil {
		h.failBody(c, fieldError("file", "缺少 file 字段"))
		return
	}
	if !enumValue(form.ContentType, "image/png", "image/jpeg", "image/webp") {
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, "仅支持 PNG / JPEG / WebP", map[string]string{"file": "仅支持 PNG / JPEG / WebP"}, nil)
		return
	}
	if len(form.Data) > 2*1024*1024 {
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, "贴图不能超过 2 MB", map[string]string{"file": "贴图不能超过 2 MB"}, nil)
		return
	}
	usage, err := h.store.TextureUsage(c.Request.Context(), projectID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if usage.Count+1 > usage.MaxFiles || usage.Bytes+int64(len(form.Data)) > usage.MaxBytes {
		message := fmt.Sprintf("贴图配额已用尽：%d/%d 个，%d/%d 字节", usage.Count, usage.MaxFiles, usage.Bytes, usage.MaxBytes)
		fail(c, h.now, http.StatusTooManyRequests, response.CodeRateLimited, message, quotaFields(usage), nil)
		return
	}
	path, err := h.storage.UploadPublicImage("textures", form.Data, form.ContentType, 2*1024*1024)
	if err != nil {
		internalWithMessage(c, h.now, err, "贴图上传失败")
		return
	}
	if err := h.store.RecordTexture(c.Request.Context(), projectID, h.user(c).ID, path, int64(len(form.Data)), form.ContentType); err != nil {
		_ = h.storage.RemovePublicImage(path, "textures")
		internalWithMessage(c, h.now, err, "贴图上传失败")
		return
	}
	usage.Count++
	usage.Bytes += int64(len(form.Data))
	success(c, h.now, http.StatusCreated, gin.H{"path": path, "bytes": len(form.Data), "mimeType": form.ContentType, "usage": usage})
}

func (h *Handler) uploadAvatar(c *gin.Context) {
	form, bodyErr := multipart(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	if form.File == nil {
		h.failBody(c, fieldError("file", "缺少 file 字段"))
		return
	}
	if !enumValue(form.ContentType, "image/png", "image/jpeg", "image/webp") {
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, "仅支持 PNG / JPEG / WebP", map[string]string{"file": "仅支持 PNG / JPEG / WebP"}, nil)
		return
	}
	if len(form.Data) > 64*1024 {
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, "头像不能超过 64 KB", map[string]string{"file": "头像不能超过 64 KB"}, nil)
		return
	}
	path, err := h.storage.UploadPublicImage("avatars", form.Data, form.ContentType, 64*1024)
	if err != nil {
		internalWithMessage(c, h.now, err, "头像上传失败")
		return
	}
	success(c, h.now, http.StatusCreated, gin.H{"path": path, "bytes": len(form.Data), "mimeType": form.ContentType})
}

func modelValidationFailure(c *gin.Context, now func() time.Time, err error) {
	var validation *modelparser.ValidationError
	if errors.As(err, &validation) {
		fail(c, now, http.StatusUnprocessableEntity, response.CodeValidationFailed, validation.Message, map[string]string{"file": validation.Message, "code": string(validation.Code)}, nil)
		return
	}
	fail(c, now, http.StatusUnprocessableEntity, response.CodeValidationFailed, "模型文件无法解析", nil, nil)
}

func cleanModelName(filename string, format modelparser.Format) string {
	base := filepath.Base(strings.ReplaceAll(filename, "\\", "/"))
	name := strings.TrimSpace(strings.Map(func(char rune) rune {
		if unicode.IsControl(char) {
			return -1
		}
		return char
	}, base))
	runes := []rune(name)
	if len(runes) > 160 {
		name = string(runes[:160])
	}
	if name == "" {
		return "model." + string(format)
	}
	return name
}

func (h *Handler) uploadModel(c *gin.Context) {
	form, bodyErr := multipart(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	projectID := strings.TrimSpace(c.Request.FormValue("projectId"))
	if !h.ownedUploadProject(c, projectID) {
		return
	}
	if form.File == nil {
		h.failBody(c, fieldError("file", "缺少 file 字段"))
		return
	}
	if len(form.Data) > content.MaxModelUploadBytes {
		fail(c, h.now, http.StatusRequestEntityTooLarge, response.CodeValidationFailed, "模型不能超过 4 MB", map[string]string{"file": "模型不能超过 4 MB"}, nil)
		return
	}
	format := modelparser.DetectFormat(form.Filename, form.ContentType)
	if format == "" {
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, "仅支持 GLB / glTF / OBJ / STL", map[string]string{"file": "仅支持 GLB / glTF / OBJ / STL"}, nil)
		return
	}
	info, err := modelparser.InspectBytes(form.Data, format)
	if err != nil {
		modelValidationFailure(c, h.now, err)
		return
	}
	usage, err := h.models.ModelUsage(c.Request.Context(), projectID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if usage.Count+1 > usage.MaxFiles || usage.Bytes+int64(len(form.Data)) > usage.MaxBytes {
		message := fmt.Sprintf("模型配额已用尽：%d/%d 个，%d/%d 字节", usage.Count, usage.MaxFiles, usage.Bytes, usage.MaxBytes)
		fail(c, h.now, http.StatusTooManyRequests, response.CodeRateLimited, message, quotaFields(usage), nil)
		return
	}
	path, err := h.storage.UploadProjectModel(projectID, form.Data, string(format))
	if err != nil {
		internalWithMessage(c, h.now, err, "模型上传失败")
		return
	}
	recorded, err := h.models.RecordModel(c.Request.Context(), RecordModelInput{ProjectID: projectID, OwnerID: h.user(c).ID, Name: cleanModelName(form.Filename, format), Format: string(format), Path: path, Bytes: int64(len(form.Data)), TriangleCount: info.TriangleCount, VertexCount: info.VertexCount, MeshCount: info.MeshCount})
	if err != nil {
		_ = h.storage.RemoveModel(path)
		internalWithMessage(c, h.now, err, "模型上传失败")
		return
	}
	usage.Count++
	usage.Bytes += int64(len(form.Data))
	success(c, h.now, http.StatusCreated, gin.H{"model": recorded, "usage": usage})
}
