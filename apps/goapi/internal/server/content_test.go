package server

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"strings"
	"testing"
	"time"

	"github.com/whoitao/snap3d/apps/goapi/internal/content"
)

const contentEntityID = "11111111-1111-4111-8111-111111111111"

type fakeContentStore struct {
	content.Store
	projectTypes map[string]content.ProjectTypeView
	assets       map[string]content.AssetPresetView
	translations map[string]map[string]content.TranslationInput
	jobs         map[string]content.ThumbnailJobView
	sequence     int
}

func newFakeContentStore() *fakeContentStore {
	return &fakeContentStore{
		projectTypes: map[string]content.ProjectTypeView{}, assets: map[string]content.AssetPresetView{},
		translations: map[string]map[string]content.TranslationInput{}, jobs: map[string]content.ThumbnailJobView{},
	}
}

func (f *fakeContentStore) ResolveLocale(_ context.Context, requested, _ string) (string, error) {
	if requested == "en-US" {
		return "en-US", nil
	}
	return "zh-CN", nil
}

func (f *fakeContentStore) ListProjectTypes(_ context.Context, _ content.ProjectTypeQuery, _ string) ([]content.ProjectTypeView, int, error) {
	items := make([]content.ProjectTypeView, 0, len(f.projectTypes))
	for _, item := range f.projectTypes {
		items = append(items, item)
	}
	return items, len(items), nil
}

func (f *fakeContentStore) FindProjectTypeByID(_ context.Context, id, _ string) (*content.ProjectTypeView, error) {
	item, ok := f.projectTypes[id]
	if !ok {
		return nil, nil
	}
	return &item, nil
}

func (f *fakeContentStore) FindProjectTypeByCode(_ context.Context, code string) (*content.ProjectTypeView, error) {
	for _, item := range f.projectTypes {
		if item.Code == code {
			copyValue := item
			return &copyValue, nil
		}
	}
	return nil, nil
}

func (f *fakeContentStore) CreateProjectType(_ context.Context, input content.ProjectTypeInput, _ string) (*content.ProjectTypeView, error) {
	f.sequence++
	id := fmt.Sprintf("10000000-0000-4000-8000-%012d", f.sequence)
	name := input.Name
	item := content.ProjectTypeView{ID: id, Code: input.Code, Name: input.Name, Description: input.Description,
		Unit: input.Unit, DisplayUnit: input.DisplayUnit, GridSize: input.GridSize, Config: input.Config,
		DefaultScene: input.DefaultScene, CoverURL: input.CoverURL, IsActive: input.IsActive, SortOrder: input.SortOrder,
		Translations: content.TranslationStats{Total: 2, Translated: 1}, CreatedAt: "2025-01-01T00:00:00Z", UpdatedAt: "2025-01-01T00:00:00Z"}
	f.projectTypes[id] = item
	f.translations["project_type:"+id] = map[string]content.TranslationInput{"zh-CN": {Name: input.Name, Description: input.Description}}
	_ = name
	return &item, nil
}

func (f *fakeContentStore) UpdateProjectType(_ context.Context, id string, patch content.ProjectTypePatch, locale string) (*content.ProjectTypeView, error) {
	item, ok := f.projectTypes[id]
	if !ok {
		return nil, nil
	}
	if patch.Unit != nil {
		item.Unit = *patch.Unit
	}
	if patch.Name != nil {
		item.Name = *patch.Name
		key := "project_type:" + id
		if f.translations[key] == nil {
			f.translations[key] = map[string]content.TranslationInput{}
		}
		f.translations[key][locale] = content.TranslationInput{Name: *patch.Name}
	}
	f.projectTypes[id] = item
	return &item, nil
}

func (f *fakeContentStore) ListAssets(_ context.Context, _ content.AssetQuery, _ string) ([]content.AssetPresetView, int, error) {
	items := make([]content.AssetPresetView, 0, len(f.assets))
	for _, item := range f.assets {
		items = append(items, item)
	}
	return items, len(items), nil
}

func (f *fakeContentStore) FindAssetByID(_ context.Context, id, _ string) (*content.AssetPresetView, error) {
	item, ok := f.assets[id]
	if !ok {
		return nil, nil
	}
	return &item, nil
}

func (f *fakeContentStore) FindAssetByKey(_ context.Context, key string) (*content.AssetPresetView, error) {
	for _, item := range f.assets {
		if item.Key == key {
			copyValue := item
			return &copyValue, nil
		}
	}
	return nil, nil
}

func (f *fakeContentStore) CreateAsset(_ context.Context, input content.AssetInput, _ string) (*content.AssetPresetView, error) {
	f.sequence++
	id := fmt.Sprintf("20000000-0000-4000-8000-%012d", f.sequence)
	item := content.AssetPresetView{ID: id, Key: input.Key, ProjectTypeID: input.ProjectTypeID, Category: input.Category,
		Name: input.Name, Kind: input.Kind, Geometry: input.Geometry, MaterialID: input.MaterialID, ThumbnailURL: input.ThumbnailURL,
		Tags: input.Tags, VariantParams: input.VariantParams, IsSystem: true, IsActive: input.IsActive, SortOrder: input.SortOrder,
		Source: "manual", ReviewStatus: "approved", BBox: json.RawMessage(`null`), Anchors: json.RawMessage(`null`), Metrics: json.RawMessage(`null`),
		CreatedAt: "2025-01-01T00:00:00Z", UpdatedAt: "2025-01-01T00:00:00Z"}
	f.assets[id] = item
	return &item, nil
}

func (f *fakeContentStore) UpdateAsset(_ context.Context, id string, patch content.AssetPatch, _, _ string) (*content.AssetPresetView, error) {
	item, ok := f.assets[id]
	if !ok {
		return nil, nil
	}
	if patch.Name != nil {
		item.Name = *patch.Name
	}
	if patch.ReviewStatus != nil {
		item.ReviewStatus = *patch.ReviewStatus
		item.ReviewNote = patch.ReviewNote
		item.ReviewedBy = contentStringPointer("admin")
		if *patch.ReviewStatus == "rejected" {
			item.IsActive = false
		}
	}
	f.assets[id] = item
	return &item, nil
}

func (f *fakeContentStore) ListTranslations(_ context.Context, entity, id string) (*content.TranslationMatrix, error) {
	if entity == "project_type" {
		if _, ok := f.projectTypes[id]; !ok {
			return nil, nil
		}
	} else if entity == "asset_preset" {
		if _, ok := f.assets[id]; !ok {
			return nil, nil
		}
	}
	items := []content.TranslationEntry{}
	missing := []string{}
	for _, language := range []struct {
		code, name string
		isDefault  bool
	}{{"zh-CN", "简体中文", true}, {"en-US", "English", false}} {
		translation, ok := f.translations[entity+":"+id][language.code]
		item := content.TranslationEntry{Locale: language.code, NativeName: language.name, Direction: "ltr", IsDefault: language.isDefault, IsEnabled: true}
		if ok {
			item.Name, item.Description, item.Translated = &translation.Name, translation.Description, true
		} else {
			missing = append(missing, language.code)
		}
		items = append(items, item)
	}
	return &content.TranslationMatrix{Entity: entity, EntityID: id, DefaultLocale: "zh-CN", Items: items, MissingLocales: missing}, nil
}

func (f *fakeContentStore) UpsertTranslation(_ context.Context, entity, id, locale string, input content.TranslationInput) (string, error) {
	if locale != "zh-CN" && locale != "en-US" {
		return "language_not_found", nil
	}
	key := entity + ":" + id
	if f.translations[key] == nil {
		f.translations[key] = map[string]content.TranslationInput{}
	}
	f.translations[key][locale] = input
	return "ok", nil
}

func (f *fakeContentStore) DeleteTranslation(_ context.Context, entity, id, locale string) (string, error) {
	if locale != "zh-CN" && locale != "en-US" {
		return "language_not_found", nil
	}
	if locale == "zh-CN" {
		return "default_locked", nil
	}
	key := entity + ":" + id
	if _, ok := f.translations[key][locale]; !ok {
		return "translation_not_found", nil
	}
	delete(f.translations[key], locale)
	return "ok", nil
}

func (f *fakeContentStore) ListThumbnailJobs(_ context.Context, _ content.ThumbnailJobQuery) ([]content.ThumbnailJobView, int, error) {
	items := make([]content.ThumbnailJobView, 0, len(f.jobs))
	for _, job := range f.jobs {
		items = append(items, job)
	}
	return items, len(items), nil
}

func (f *fakeContentStore) EnqueueThumbnailJobs(_ context.Context, input content.CreateThumbnailJobsInput, requestedBy string) ([]content.ThumbnailJobView, error) {
	items := []content.ThumbnailJobView{}
	for _, entityID := range input.IDs {
		id := "30000000-0000-4000-8000-000000000001"
		job := content.ThumbnailJobView{ID: id, EntityType: input.EntityType, EntityID: entityID, Status: "queued", RequestedBy: &requestedBy,
			CreatedAt: "2025-01-01T00:00:00Z", UpdatedAt: "2025-01-01T00:00:00Z"}
		f.jobs[id] = job
		items = append(items, job)
	}
	return items, nil
}

func (f *fakeContentStore) UpdateThumbnailJob(_ context.Context, id string, patch content.ThumbnailJobPatch) (*content.ThumbnailJobView, error) {
	job, ok := f.jobs[id]
	if !ok {
		return nil, nil
	}
	job.Status = patch.Status
	switch patch.Status {
	case "running":
		job.Attempts++
		job.LastError = nil
	case "done":
		job.LastError = nil
		job.CompletedAt = contentStringPointer("2025-01-01T00:00:00Z")
	case "failed":
		if patch.Error != nil {
			job.LastError = patch.Error
		} else {
			job.LastError = contentStringPointer("缩略图生成失败")
		}
	}
	f.jobs[id] = job
	return &job, nil
}

func (f *fakeContentStore) ThumbnailCoverage(context.Context) (*content.ThumbnailCoverage, error) {
	return &content.ThumbnailCoverage{Items: []content.ThumbnailCoverageItem{{EntityType: "asset_preset", Total: 2, WithThumb: 1, Missing: 1, Queued: 1}}}, nil
}

func contentStringPointer(value string) *string { return &value }

func contentRouterWith(authStore *fakeAuthStore, contentStore content.Store, storage *content.StorageClient) http.Handler {
	return NewRouter(Options{Version: "0.1.0", StartedAt: contractNow.Add(-5 * time.Second), Now: func() time.Time { return contractNow },
		AuthStore: authStore, ContentStore: contentStore, ContentStorage: storage, SessionSecret: testSessionSecret})
}

func TestContentRequiresAdminPermissionAndCSRF(t *testing.T) {
	authStore := seededAuthStore()
	router := contentRouterWith(authStore, newFakeContentStore(), nil)
	reader := adminUser("content_admin", []string{"project_types:read"})
	authStore.addUser(reader, "")

	rec := request(router, http.MethodGet, "/v1/admin/project-types", nil)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("未登录 = %d", rec.Code)
	}
	rec = requestWith(router, http.MethodGet, "/v1/admin/project-types", adminHeaders(reader, ""))
	if rec.Code != http.StatusOK {
		t.Fatalf("项目类型读取 = %d %s", rec.Code, rec.Body.String())
	}
	body := `{"code":"furniture","name":"家具","unit":"m","displayUnit":"m"}`
	rec = jsonRequest(router, http.MethodPost, "/v1/admin/project-types", body, adminHeaders(reader, ""))
	if rec.Code != http.StatusForbidden {
		t.Fatalf("缺少写权限 = %d", rec.Code)
	}
	writer := adminUser("content_admin", []string{"project_types:read", "project_types:write"})
	authStore.addUser(writer, "")
	rec = jsonRequest(router, http.MethodPost, "/v1/admin/project-types", body, adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusCreated {
		t.Fatalf("创建项目类型 = %d %s", rec.Code, rec.Body.String())
	}
	rec = jsonRequest(router, http.MethodPost, "/v1/admin/project-types", body, adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusConflict || decodeResponse(t, rec)["code"] != float64(40900) {
		t.Fatalf("重复项目类型 = %d %s", rec.Code, rec.Body.String())
	}
	if len(authStore.auditsByAction("project_type.create")) != 1 {
		t.Fatal("项目类型创建未写审计")
	}
}

func TestContentAssetReviewFieldPermissions(t *testing.T) {
	authStore := seededAuthStore()
	store := newFakeContentStore()
	geometry := json.RawMessage(`{"kind":"primitive","shape":"box","params":{"width":1,"height":1,"depth":1}}`)
	store.assets[contentEntityID] = content.AssetPresetView{ID: contentEntityID, Key: "furniture.chair", Name: "椅子", Kind: "primitive", Category: "chair", Geometry: geometry, ReviewStatus: "pending", IsActive: true, Tags: []string{}, VariantParams: json.RawMessage(`{}`), BBox: json.RawMessage(`null`), Anchors: json.RawMessage(`null`), Metrics: json.RawMessage(`null`)}
	router := contentRouterWith(authStore, store, nil)

	reviewer := adminUser("content_admin", []string{"library:review"})
	authStore.addUser(reviewer, "")
	path := "/v1/admin/library/assets/" + contentEntityID
	rec := jsonRequest(router, http.MethodPatch, path, `{"name":"新名称"}`, adminHeaders(reviewer, "csrf-admin"))
	if rec.Code != http.StatusForbidden {
		t.Fatalf("审核人修改名称 = %d %s", rec.Code, rec.Body.String())
	}
	rec = jsonRequest(router, http.MethodPatch, path, `{"reviewStatus":"approved"}`, adminHeaders(reviewer, "csrf-admin"))
	if rec.Code != http.StatusOK {
		t.Fatalf("审核通过 = %d %s", rec.Code, rec.Body.String())
	}
	rec = jsonRequest(router, http.MethodPatch, path, `{"reviewStatus":"rejected"}`, adminHeaders(reviewer, "csrf-admin"))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("驳回缺少备注 = %d", rec.Code)
	}
	writer := adminUser("content_admin", []string{"library:write"})
	authStore.addUser(writer, "")
	rec = jsonRequest(router, http.MethodPatch, path, `{"reviewStatus":"approved"}`, adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusForbidden {
		t.Fatalf("写入人审核 = %d", rec.Code)
	}
	rec = jsonRequest(router, http.MethodPatch, path, `{"name":"新名称"}`, adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusOK {
		t.Fatalf("写入人修改名称 = %d %s", rec.Code, rec.Body.String())
	}
}

func TestContentFastenerValidation(t *testing.T) {
	authStore := seededAuthStore()
	store := newFakeContentStore()
	store.projectTypes[contentEntityID] = content.ProjectTypeView{ID: contentEntityID, Code: "mechanical", Unit: "mm"}
	writer := adminUser("content_admin", []string{"library:write"})
	authStore.addUser(writer, "")
	router := contentRouterWith(authStore, store, nil)
	body := `{"key":"mechanical.bolt","projectTypeId":"` + contentEntityID + `","category":"fastener","name":"螺栓","kind":"procedural","geometry":{"kind":"procedural","shape":"threadedFastener","partType":"bolt","headType":"hex","params":{"diameter":20,"pitch":1.25,"length":30,"threadLength":22}}}`
	rec := jsonRequest(router, http.MethodPost, "/v1/admin/library/assets", body, adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusUnprocessableEntity || decodeResponse(t, rec)["code"] != float64(40001) {
		t.Fatalf("紧固件越界 = %d %s", rec.Code, rec.Body.String())
	}
}

func TestContentTranslationMatrixRules(t *testing.T) {
	authStore := seededAuthStore()
	store := newFakeContentStore()
	store.projectTypes[contentEntityID] = content.ProjectTypeView{ID: contentEntityID, Code: "furniture", Name: "家具"}
	store.translations["project_type:"+contentEntityID] = map[string]content.TranslationInput{"zh-CN": {Name: "家具"}}
	writer := adminUser("content_admin", []string{"project_types:read", "project_types:write"})
	authStore.addUser(writer, "")
	router := contentRouterWith(authStore, store, nil)
	base := "/v1/admin/project-types/" + contentEntityID + "/translations"

	rec := requestWith(router, http.MethodGet, base, adminHeaders(writer, ""))
	if rec.Code != http.StatusOK {
		t.Fatalf("翻译矩阵 = %d %s", rec.Code, rec.Body.String())
	}
	rec = requestWith(router, http.MethodDelete, base+"/zh-CN", adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusConflict {
		t.Fatalf("删除默认语言 = %d", rec.Code)
	}
	rec = requestWith(router, http.MethodDelete, base+"/en-US", adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("删除不存在翻译 = %d %s", rec.Code, rec.Body.String())
	}
	rec = jsonRequest(router, http.MethodPut, base+"/en-US", `{"name":"Furniture"}`, adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusOK {
		t.Fatalf("写入英文翻译 = %d %s", rec.Code, rec.Body.String())
	}
	rec = jsonRequest(router, http.MethodPut, base+"/fr-FR", `{"name":"Meuble"}`, adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("不存在语言 = %d", rec.Code)
	}
	rec = requestWith(router, http.MethodDelete, base+"/en-US", adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusOK {
		t.Fatalf("删除英文翻译 = %d", rec.Code)
	}
	if len(authStore.auditsByAction("translation.update")) != 1 || len(authStore.auditsByAction("translation.delete")) != 1 {
		t.Fatal("翻译审计数量不正确")
	}
}

func TestContentThumbnailJobsAndCoverage(t *testing.T) {
	authStore := seededAuthStore()
	store := newFakeContentStore()
	writer := adminUser("content_admin", []string{"library:read", "library:write"})
	authStore.addUser(writer, "")
	router := contentRouterWith(authStore, store, nil)

	rec := jsonRequest(router, http.MethodPost, "/v1/admin/thumbnail-jobs", `{"entityType":"asset_preset","ids":["`+contentEntityID+`"]}`, adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusOK {
		t.Fatalf("创建缩略图任务 = %d %s", rec.Code, rec.Body.String())
	}
	jobID := "30000000-0000-4000-8000-000000000001"
	rec = jsonRequest(router, http.MethodPatch, "/v1/admin/thumbnail-jobs/"+jobID, `{"status":"running"}`, adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusOK || decodeResponse(t, rec)["data"].(map[string]any)["attempts"] != float64(1) {
		t.Fatalf("任务运行 = %d %s", rec.Code, rec.Body.String())
	}
	rec = jsonRequest(router, http.MethodPatch, "/v1/admin/thumbnail-jobs/"+jobID, `{"status":"failed"}`, adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusOK || decodeResponse(t, rec)["data"].(map[string]any)["lastError"] != "缩略图生成失败" {
		t.Fatalf("任务失败 = %d %s", rec.Code, rec.Body.String())
	}
	rec = requestWith(router, http.MethodGet, "/v1/admin/library/coverage", adminHeaders(writer, ""))
	if rec.Code != http.StatusOK {
		t.Fatalf("覆盖率 = %d", rec.Code)
	}
}

func TestContentImageUpload(t *testing.T) {
	var requests []string
	supabase := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests = append(requests, r.Method+" "+r.URL.Path)
		w.WriteHeader(http.StatusOK)
	}))
	defer supabase.Close()
	storage := content.NewStorageClient(supabase.URL, "service-key", "snap3d")
	authStore := seededAuthStore()
	writer := adminUser("content_admin", []string{"project_types:write"})
	authStore.addUser(writer, "")
	router := contentRouterWith(authStore, newFakeContentStore(), storage)

	body := &bytes.Buffer{}
	multipartWriter := multipart.NewWriter(body)
	header := textproto.MIMEHeader{}
	header.Set("Content-Disposition", `form-data; name="file"; filename="thumb.png"`)
	header.Set("Content-Type", "image/png")
	part, err := multipartWriter.CreatePart(header)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = part.Write([]byte("png-data"))
	_ = multipartWriter.Close()
	req := httptest.NewRequest(http.MethodPost, "/v1/admin/uploads/thumbnail", body)
	req.Header.Set("Content-Type", multipartWriter.FormDataContentType())
	for name, value := range adminHeaders(writer, "csrf-admin") {
		req.Header.Set(name, value)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("上传缩略图 = %d %s", rec.Code, rec.Body.String())
	}
	path := decodeResponse(t, rec)["data"].(map[string]any)["path"].(string)
	if !strings.HasPrefix(path, "thumbnails/uploads/") || !strings.HasSuffix(path, ".png") {
		t.Fatalf("上传路径 = %q", path)
	}
	if len(requests) != 1 || !strings.HasPrefix(requests[0], "POST /storage/v1/object/snap3d/thumbnails/uploads/") {
		t.Fatalf("Storage 请求 = %v", requests)
	}
}
