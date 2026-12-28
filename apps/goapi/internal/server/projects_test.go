package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/whoitao/snap3d/apps/goapi/internal/content"
	"github.com/whoitao/snap3d/apps/goapi/internal/projects"
	domain "github.com/whoitao/snap3d/apps/goapi/internal/scene"
)

const testProjectID = "77777777-7777-4777-8777-777777777777"
const testSceneTypeID = "11111111-1111-4111-8111-111111111111"

type fakeProjectStore struct {
	projects.Store
	project      *projects.Project
	count        int
	exists       bool
	saveResult   projects.SaveResult
	saveCalls    int
	lastRevision int
	lastUpdate   projects.UpdateInput
	shareReason  string
	updateResult *projects.ProjectSummary
}

func testProject() *projects.Project {
	return &projects.Project{ProjectSummary: projects.ProjectSummary{ID: testProjectID, Name: "Demo", ProjectTypeID: testSceneTypeID, ProjectTypeCode: "generic", ProjectTypeName: "Generic", Status: "draft", Visibility: "private", Revision: 2, CreatedAt: "2025-01-01T00:00:00Z", UpdatedAt: "2025-01-01T00:00:00Z"}, OwnerID: testWebUserID, SchemaVersion: 2, Scene: json.RawMessage(`{"schemaVersion":2,"projectType":"generic","nodes":[]}`)}
}

func (f *fakeProjectStore) Find(_ context.Context, id, ownerID string) (*projects.Project, error) {
	if f.project != nil && f.project.ID == id && f.project.OwnerID == ownerID {
		copyValue := *f.project
		return &copyValue, nil
	}
	return nil, nil
}
func (f *fakeProjectStore) FindMeta(ctx context.Context, id, ownerID string) (*projects.ProjectMeta, error) {
	project, err := f.Find(ctx, id, ownerID)
	if project == nil || err != nil {
		return nil, err
	}
	return &projects.ProjectMeta{ProjectSummary: project.ProjectSummary, OwnerID: project.OwnerID, SchemaVersion: project.SchemaVersion}, nil
}
func (f *fakeProjectStore) Count(context.Context, string) (int, error) { return f.count, nil }
func (f *fakeProjectStore) List(context.Context, string, projects.ListQuery) ([]projects.ProjectSummary, int, error) {
	return []projects.ProjectSummary{}, 0, nil
}
func (f *fakeProjectStore) Exists(context.Context, string) (bool, error) { return f.exists, nil }
func (f *fakeProjectStore) SaveScene(_ context.Context, _, _ string, input projects.UpdateInput, revision int) (projects.SaveResult, error) {
	f.saveCalls++
	f.lastRevision, f.lastUpdate = revision, input
	return f.saveResult, nil
}
func (f *fakeProjectStore) Update(_ context.Context, _, _ string, input projects.UpdateInput) (*projects.ProjectSummary, error) {
	f.lastUpdate = input
	if f.updateResult != nil {
		copyValue := *f.updateResult
		return &copyValue, nil
	}
	copyValue := f.project.ProjectSummary
	copyValue.Revision++
	return &copyValue, nil
}
func (f *fakeProjectStore) CreateShare(context.Context, string, string, *time.Time) (projects.Share, string, error) {
	return projects.Share{}, f.shareReason, nil
}

type fakeP5Content struct {
	projects.ContentStore
	projectType  *content.ProjectTypeView
	template     *content.SceneTemplateView
	adminProject *content.AdminProjectView
	adminItems   []content.AdminProjectView
	adminTotal   int
}

func (f *fakeP5Content) ResolveLocale(_ context.Context, requested, accepted string) (string, error) {
	if requested != "" {
		return requested, nil
	}
	if strings.HasPrefix(strings.ToLower(accepted), "en-us") {
		return "en-US", nil
	}
	return "zh-CN", nil
}
func (f *fakeP5Content) ListAdminProjects(_ context.Context, query content.AdminProjectQuery, _ string) ([]content.AdminProjectView, int, error) {
	if f.adminItems == nil {
		return []content.AdminProjectView{}, f.adminTotal, nil
	}
	return f.adminItems, f.adminTotal, nil
}
func (f *fakeP5Content) UnpublishAdminProject(context.Context, string) (*content.AdminProjectView, error) {
	return f.adminProject, nil
}
func (f *fakeP5Content) FindProjectTypeByID(context.Context, string, string) (*content.ProjectTypeView, error) {
	return f.projectType, nil
}
func (f *fakeP5Content) FindSceneTemplateByKey(context.Context, string) (*content.SceneTemplateView, error) {
	return f.template, nil
}
func (f *fakeP5Content) CreateSceneTemplate(_ context.Context, input content.SceneTemplateInput, _ string) (*content.SceneTemplateView, error) {
	return &content.SceneTemplateView{ID: contentEntityID, Key: input.Key, ProjectTypeID: input.ProjectTypeID, Name: input.Name, Scene: input.Scene, SchemaVersion: input.SchemaVersion, CreatedAt: "2025-01-01T00:00:00Z", UpdatedAt: "2025-01-01T00:00:00Z"}, nil
}

type fakeProjectModels struct {
	projects.ModelStore
	usage        projects.Usage
	recordErr    error
	deletedModel *projects.AdminModel
}

func (f *fakeProjectModels) ModelUsage(context.Context, string) (projects.Usage, error) {
	return f.usage, nil
}
func (f *fakeProjectModels) RecordModel(context.Context, projects.RecordModelInput) (*projects.ModelManifest, error) {
	return nil, f.recordErr
}
func (f *fakeProjectModels) ProjectModelCatalog(context.Context, string) (*projects.ModelCatalog, error) {
	return &projects.ModelCatalog{Models: map[string]projects.ModelInfo{}}, nil
}
func (f *fakeProjectModels) DeleteAdminModel(context.Context, string) (*projects.AdminModel, error) {
	return f.deletedModel, nil
}

type fakeProjectStorage struct {
	projects.Storage
	uploaded string
	removed  string
}

func (f *fakeProjectStorage) UploadProjectModel(_ string, _ []byte, format string) (string, error) {
	f.uploaded = "models/projects/" + testProjectID + "/model." + format
	return f.uploaded, nil
}
func (f *fakeProjectStorage) RemoveModel(path string) error { f.removed = path; return nil }

func projectTestRouter(store *fakeProjectStore, contentStore *fakeP5Content, modelStore *fakeProjectModels, storage *fakeProjectStorage) (http.Handler, *fakeAuthStore) {
	authStore := seededAuthStore()
	if store.project == nil {
		store.project = testProject()
	}
	if contentStore.projectType == nil {
		contentStore.projectType = &content.ProjectTypeView{ID: testSceneTypeID, Code: "generic", Name: "Generic", Unit: "cm", DisplayUnit: "cm", GridSize: 0.1, Config: json.RawMessage(`{"sceneLimits":{"maxNodes":500,"maxTriangles":300000,"maxShadowLights":8}}`), DefaultScene: json.RawMessage(`{}`), IsActive: true}
	}
	return NewRouter(Options{Version: "0.1.0", StartedAt: contractNow, Now: func() time.Time { return contractNow }, AuthStore: authStore, SessionSecret: testSessionSecret, ContentStore: newFakeContentStore(), ProjectStore: store, ProjectContentStore: contentStore, ProjectModelStore: modelStore, AssetModelStore: &fakeProjectModelsAssets{}, ProjectStorage: storage, DisableSceneV3: true}), authStore
}

type fakeProjectModelsAssets struct{ projects.AssetModelStore }

func TestP5RequiresWebSessionCSRFAndAdminPermission(t *testing.T) {
	router, _ := projectTestRouter(&fakeProjectStore{}, &fakeP5Content{}, &fakeProjectModels{}, &fakeProjectStorage{})
	if rec := request(router, http.MethodGet, "/v1/projects", nil); rec.Code != http.StatusUnauthorized {
		t.Fatalf("未认证项目列表 = %d", rec.Code)
	}
	web := legacyWebUser()
	if rec := jsonRequest(router, http.MethodPost, "/v1/projects", `{}`, webHeaders(web, "")); rec.Code != http.StatusForbidden {
		t.Fatalf("项目创建缺少 CSRF = %d", rec.Code)
	}
	admin := adminUser("content_admin", []string{"dashboard:read"})
	// 在已有认证 Store 中增加管理员，验证 RBAC 发生在业务 Store 之前。
	// 重新构建路由以保持各用例的会话和 Store 状态独立。
	authStore := seededAuthStore()
	authStore.addUser(admin, "")
	router = NewRouter(Options{Now: func() time.Time { return contractNow }, AuthStore: authStore, SessionSecret: testSessionSecret, ContentStore: newFakeContentStore(), ProjectStore: &fakeProjectStore{project: testProject()}, ProjectContentStore: &fakeP5Content{}, ProjectModelStore: &fakeProjectModels{}, AssetModelStore: &fakeProjectModelsAssets{}})
	if rec := requestWith(router, http.MethodGet, "/v1/admin/asset-models", adminHeaders(admin, "")); rec.Code != http.StatusForbidden {
		t.Fatalf("缺少 library:read = %d", rec.Code)
	}
}

func TestProjectSaveRevisionShrinkAndBackupHeader(t *testing.T) {
	store := &fakeProjectStore{project: testProject()}
	router, _ := projectTestRouter(store, &fakeP5Content{}, &fakeProjectModels{}, &fakeProjectStorage{})
	web := legacyWebUser()
	body := sceneRequestBody(t)
	rec := jsonRequest(router, http.MethodPatch, "/v1/projects/"+testProjectID, body, webHeaders(web, "csrf-web"))
	if rec.Code != http.StatusConflict || decodeResponse(t, rec)["code"] != float64(40904) || store.saveCalls != 0 {
		t.Fatalf("缺失 If-Match = %d %s calls=%d", rec.Code, rec.Body.String(), store.saveCalls)
	}
	headers := webHeaders(web, "csrf-web")
	headers["If-Match"] = `W/"2"`
	store.saveResult = projects.SaveResult{Reason: "scene_shrink", ExistingNodes: 100, IncomingNodes: 0}
	rec = jsonRequest(router, http.MethodPatch, "/v1/projects/"+testProjectID, body, headers)
	if rec.Code != http.StatusConflict || decodeResponse(t, rec)["code"] != float64(40905) || store.lastRevision != 2 {
		t.Fatalf("缩减保护 = %d %s", rec.Code, rec.Body.String())
	}
	backup := 7
	store.saveResult = projects.SaveResult{Project: &projects.ProjectSaveResult{ID: testProjectID, Name: "Demo", Revision: 3, UpdatedAt: "2025-01-01T00:00:00Z"}, BackupVersion: &backup}
	rec = jsonRequest(router, http.MethodPatch, "/v1/projects/"+testProjectID, body, headers)
	if rec.Code != http.StatusOK || rec.Header().Get("x-snap3d-backup-version") != "7" {
		t.Fatalf("保存备份响应 = %d %s header=%q", rec.Code, rec.Body.String(), rec.Header().Get("x-snap3d-backup-version"))
	}
}

func TestVersionOwnershipAndShareQuota(t *testing.T) {
	store := &fakeProjectStore{project: testProject(), exists: true, shareReason: "quota"}
	router, _ := projectTestRouter(store, &fakeP5Content{}, &fakeProjectModels{}, &fakeProjectStorage{})
	web := legacyWebUser()
	foreign := testProject()
	foreign.OwnerID = "88888888-8888-4888-8888-888888888888"
	store.project = foreign
	rec := requestWith(router, http.MethodGet, "/v1/projects/"+testProjectID+"/versions", webHeaders(web, ""))
	if rec.Code != http.StatusForbidden {
		t.Fatalf("他人项目版本 = %d %s", rec.Code, rec.Body.String())
	}
	store.project = testProject()
	rec = jsonRequest(router, http.MethodPost, "/v1/projects/"+testProjectID+"/shares", `{}`, webHeaders(web, "csrf-web"))
	if rec.Code != http.StatusUnprocessableEntity || decodeResponse(t, rec)["code"] != float64(42200) {
		t.Fatalf("分享配额 = %d %s", rec.Code, rec.Body.String())
	}
}

func TestModelUploadCompensatesStorageWhenRecordFails(t *testing.T) {
	store := &fakeProjectStore{project: testProject()}
	models := &fakeProjectModels{usage: projects.Usage{MaxFiles: 50, MaxBytes: 100 * 1024 * 1024}, recordErr: errors.New("insert failed")}
	storage := &fakeProjectStorage{}
	router, _ := projectTestRouter(store, &fakeP5Content{}, models, storage)
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	_ = writer.WriteField("projectId", testProjectID)
	header := make(textproto.MIMEHeader)
	header.Set("Content-Disposition", `form-data; name="file"; filename="one.stl"`)
	header.Set("Content-Type", "model/stl")
	file, _ := writer.CreatePart(header)
	_, _ = file.Write([]byte("solid one\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid one\n"))
	_ = writer.Close()
	req := httptest.NewRequest(http.MethodPost, "/v1/uploads/model", &body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	for key, value := range webHeaders(legacyWebUser(), "csrf-web") {
		req.Header.Set(key, value)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusInternalServerError || decodeResponse(t, rec)["message"] != "模型上传失败" || storage.uploaded == "" || storage.removed != storage.uploaded {
		t.Fatalf("模型失败补偿 = %d %s uploaded=%q removed=%q", rec.Code, rec.Body.String(), storage.uploaded, storage.removed)
	}
}

func TestSceneTemplateKeyConflict(t *testing.T) {
	router, authStore := projectTestRouter(&fakeProjectStore{}, &fakeP5Content{template: &content.SceneTemplateView{ID: contentEntityID}}, &fakeProjectModels{}, &fakeProjectStorage{})
	admin := adminUser("content_admin", []string{"library:write"})
	authStore.addUser(admin, "")
	body := templateRequestBody(t)
	rec := jsonRequest(router, http.MethodPost, "/v1/admin/scene-templates", body, adminHeaders(admin, "csrf-admin"))
	if rec.Code != http.StatusConflict || !strings.Contains(rec.Body.String(), "模板键已存在") {
		t.Fatalf("模板键冲突 = %d %s", rec.Code, rec.Body.String())
	}
}

func validScene() json.RawMessage {
	return domain.CreateInitial(domain.ProjectType{Code: "generic", Unit: "cm", DisplayUnit: "cm", GridSize: 0.1, Config: json.RawMessage(`{"sceneLimits":{"maxNodes":500,"maxTriangles":300000,"maxShadowLights":8}}`), DefaultScene: json.RawMessage(`{}`)}, contractNow)
}

func sceneRequestBody(t *testing.T) string {
	t.Helper()
	encoded, err := json.Marshal(map[string]any{"scene": validScene()})
	if err != nil {
		t.Fatal(err)
	}
	return string(encoded)
}

func templateRequestBody(t *testing.T) string {
	t.Helper()
	encoded, err := json.Marshal(map[string]any{"key": "generic.default", "projectTypeId": testSceneTypeID, "name": "默认", "scene": validScene(), "schemaVersion": 2})
	if err != nil {
		t.Fatal(err)
	}
	return string(encoded)
}

func TestNodeP5Golden(t *testing.T) {
	data, err := os.ReadFile("../../testdata/contract/node-baseline.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture fixtureFile
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	now, err := time.Parse(time.RFC3339Nano, fixture.Clock)
	if err != nil {
		t.Fatal(err)
	}
	scenarios := map[string]bool{"project-save": true, "admin-project-list": true, "admin-project-list-invalid-locale": true, "admin-unpublish": true, "admin-unpublish-invalid-id": true}
	count := 0
	for _, testCase := range fixture.Cases {
		if !scenarios[testCase.Scenario] {
			continue
		}
		count++
		t.Run(testCase.Name, func(t *testing.T) {
			authStore := seededAuthStore()
			projectStore := &fakeProjectStore{}
			contentStore := &fakeP5Content{}
			if strings.HasPrefix(testCase.Scenario, "admin-") {
				admin := adminUser("content_admin", []string{"projects:read_all", "projects:moderate"})
				admin.ID = "11111111-1111-4111-8111-111111111111"
				authStore.addUser(admin, "")
			}
			switch testCase.Scenario {
			case "project-save":
				projectStore.project = &projects.Project{ProjectSummary: projects.ProjectSummary{ID: "33333333-3333-4333-8333-333333333333", Name: "Before", ProjectTypeID: "44444444-4444-4444-8444-444444444444", ProjectTypeCode: "interior", ProjectTypeName: "Interior", Status: "draft", Visibility: "private", Revision: 7, LastSavedAt: stringPointer("2025-12-24T00:00:00.000Z"), CreatedAt: "2025-12-01T00:00:00.000Z", UpdatedAt: "2025-12-24T00:00:00.000Z"}, OwnerID: testWebUserID, SchemaVersion: 2, Scene: json.RawMessage(`{"schemaVersion":2,"nodes":[]}`)}
				projectStore.updateResult = &projects.ProjectSummary{ID: projectStore.project.ID, Name: "Renamed", ProjectTypeID: projectStore.project.ProjectTypeID, ProjectTypeCode: "interior", ProjectTypeName: "Interior", Status: "draft", Visibility: "private", Revision: 7, LastSavedAt: stringPointer("2025-12-24T00:00:00.000Z"), CreatedAt: "2025-12-01T00:00:00.000Z", UpdatedAt: "2025-12-24T00:00:00.000Z"}
			case "admin-unpublish":
				contentStore.adminProject = &content.AdminProjectView{ID: "55555555-5555-4555-8555-555555555555", Name: "Moderated project", OwnerID: testWebUserID, OwnerEmail: "user@snap3d.local", OwnerDisplayName: "Web User", ProjectTypeID: "44444444-4444-4444-8444-444444444444", ProjectTypeCode: "interior", ProjectTypeName: "Interior", Status: "archived", Visibility: "private", Slug: stringPointer("moderated-project"), Revision: 3, PublishedAt: stringPointer("2025-12-20T00:00:00.000Z"), LastSavedAt: stringPointer("2025-12-20T00:00:00.000Z"), CreatedAt: "2025-12-01T00:00:00.000Z", UpdatedAt: "2025-12-25T00:00:00.000Z"}
			}
			router := NewRouter(Options{Version: "0.1.0", StartedAt: now.Add(-5 * time.Second), Now: func() time.Time { return now }, AuthStore: authStore, SessionSecret: fixture.SessionSecret, ContentStore: newFakeContentStore(), ProjectStore: projectStore, ProjectContentStore: contentStore, ProjectModelStore: &fakeProjectModels{}, AssetModelStore: &fakeProjectModelsAssets{}, DisableSceneV3: true})
			var requestBody strings.Reader
			if testCase.Body != nil {
				encoded, err := json.Marshal(testCase.Body)
				if err != nil {
					t.Fatal(err)
				}
				requestBody = *strings.NewReader(string(encoded))
			}
			req := httptest.NewRequest(testCase.Method, testCase.Path, &requestBody)
			for name, value := range testCase.Headers {
				req.Header.Set(name, value)
			}
			if testCase.Body != nil {
				req.Header.Set("Content-Type", "application/json")
			}
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			if rec.Code != testCase.Expected.Status {
				t.Fatalf("status = %d, want %d; body=%s", rec.Code, testCase.Expected.Status, rec.Body.String())
			}
			var actual any
			if err := json.Unmarshal(rec.Body.Bytes(), &actual); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(actual, testCase.Expected.Body) {
				actualJSON, _ := json.Marshal(actual)
				expectedJSON, _ := json.Marshal(testCase.Expected.Body)
				t.Fatalf("body mismatch\nactual: %s\nexpected: %s", actualJSON, expectedJSON)
			}
		})
	}
	if count != 6 {
		t.Fatalf("P5 golden cases = %d, want 6", count)
	}
}

func TestAdminDeleteModelRemovesRecordAndStorage(t *testing.T) {
	authStore := seededAuthStore()
	admin := adminUser("content_admin", []string{"projects:read_all", "projects:moderate"})
	authStore.addUser(admin, "")
	modelStore := &fakeProjectModels{deletedModel: &projects.AdminModel{ID: testProjectID, ProjectID: testProjectID, Name: "chair.glb", StoragePath: "models/projects/p/m.glb"}}
	storage := &fakeProjectStorage{}
	router := NewRouter(Options{
		Version: "0.1.0", StartedAt: contractNow, Now: func() time.Time { return contractNow },
		AuthStore: authStore, SessionSecret: testSessionSecret,
		ProjectStore: &fakeProjectStore{}, ProjectModelStore: modelStore, ProjectStorage: storage,
	})
	rec := jsonRequest(router, http.MethodDelete, "/v1/admin/models/"+testProjectID, "", adminHeaders(admin, "csrf-admin"))
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if storage.removed != "models/projects/p/m.glb" {
		t.Fatalf("removed = %q", storage.removed)
	}

	modelStore.deletedModel = nil
	rec = jsonRequest(router, http.MethodDelete, "/v1/admin/models/"+testProjectID, "", adminHeaders(admin, "csrf-admin"))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("missing status = %d, body = %s", rec.Code, rec.Body.String())
	}
	rec = jsonRequest(router, http.MethodDelete, "/v1/admin/models/not-a-uuid", "", adminHeaders(admin, "csrf-admin"))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("invalid id status = %d", rec.Code)
	}
}
