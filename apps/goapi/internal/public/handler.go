package public

import (
	"errors"
	"fmt"
	"log"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/response"
)

const (
	ShareStatusOK      = "ok"
	ShareStatusRevoked = "revoked"
	ShareStatusMissing = "missing"
)

var (
	slugPattern  = regexp.MustCompile(`^[a-z0-9][a-z0-9-]*$`)
	tokenPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{16,64}$`)
)

type Handler struct {
	content ContentStore
	models  ModelStore
	audits  AuditStore
	now     func() time.Time
}

func NewHandler(content ContentStore, models ModelStore, audits AuditStore, now func() time.Time) *Handler {
	if now == nil {
		now = time.Now
	}
	return &Handler{content: content, models: models, audits: audits, now: now}
}

func (h *Handler) Register(router *gin.Engine) {
	routes := []struct {
		path          string
		handler       gin.HandlerFunc
		cacheSeconds  int
		requireLocale bool
		noStore       bool
	}{
		{path: "/v1/languages", handler: h.languages, cacheSeconds: 1800},
		{path: "/v1/meta/bootstrap", handler: h.bootstrap, cacheSeconds: 1800, requireLocale: true},
		{path: "/v1/project-types", handler: h.projectTypes, cacheSeconds: 1800, requireLocale: true},
		{path: "/v1/library/assets", handler: h.assets, cacheSeconds: 60, requireLocale: true},
		{path: "/v1/library/materials", handler: h.materials, cacheSeconds: 60, requireLocale: true},
		{path: "/v1/library/environments", handler: h.environments, cacheSeconds: 60, requireLocale: true},
		{path: "/v1/library/lights", handler: h.lights, cacheSeconds: 60, requireLocale: true},
		{path: "/v1/library/catalog", handler: h.catalog, cacheSeconds: 60, requireLocale: true},
		{path: "/v1/templates", handler: h.templates, cacheSeconds: 60, requireLocale: true},
		{path: "/v1/showcase/featured", handler: h.featured, cacheSeconds: 60},
		{path: "/v1/showcase/share/:token/status", handler: h.shareStatus, noStore: true},
		{path: "/v1/showcase/share/:token", handler: h.share, noStore: true},
		{path: "/v1/showcase/:slug", handler: h.showcase, cacheSeconds: 60, requireLocale: true},
		{path: "/v1/library/models/:id", handler: h.model, cacheSeconds: 60},
	}
	for _, route := range routes {
		handlers := make([]gin.HandlerFunc, 0, 3)
		handlers = append(handlers, requestMetaCache())
		if route.noStore {
			handlers = append(handlers, noStoreCache())
		} else if route.cacheSeconds > 0 {
			handlers = append(handlers, publicCache(route.cacheSeconds, route.requireLocale))
		}
		handlers = append(handlers, route.handler)
		router.GET(route.path, handlers...)
		router.HEAD(route.path, handlers...)
	}
}

// publicCache 给公开只读接口加 CDN 缓存：s-maxage 控制边缘缓存秒数，
// stale-while-revalidate 允许在后台刷新期间继续返回旧数据。
// 仅对成功 200 且（依赖语言的路由）URL 带 locale 时缓存；其它响应一律 no-store。
func publicCache(seconds int, requireLocale bool) gin.HandlerFunc {
	value := fmt.Sprintf("public, s-maxage=%d, stale-while-revalidate=300", seconds)
	return func(c *gin.Context) {
		cacheable := !requireLocale || strings.TrimSpace(c.Query("locale")) != ""
		c.Writer = &cacheResponseWriter{ResponseWriter: c.Writer, cacheable: cacheable, value: value}
		c.Next()
	}
}

func noStoreCache() gin.HandlerFunc {
	return func(c *gin.Context) {
		setNoStore(c.Writer.Header())
		c.Next()
	}
}

func setNoStore(header http.Header) {
	header.Set("Cache-Control", "no-store")
	header.Set("Vercel-CDN-Cache-Control", "no-store")
}

type cacheResponseWriter struct {
	gin.ResponseWriter
	cacheable bool
	value     string
	decided   bool
}

func (w *cacheResponseWriter) apply() {
	if w.decided {
		return
	}
	w.decided = true
	if w.cacheable && w.Status() == http.StatusOK {
		w.Header().Set("Cache-Control", w.value)
		w.Header().Set("Vercel-CDN-Cache-Control", w.value)
		return
	}
	setNoStore(w.Header())
}

func (w *cacheResponseWriter) WriteHeaderNow() {
	w.apply()
	w.ResponseWriter.WriteHeaderNow()
}

func (w *cacheResponseWriter) Write(data []byte) (int, error) {
	w.apply()
	return w.ResponseWriter.Write(data)
}

func (w *cacheResponseWriter) WriteString(data string) (int, error) {
	w.apply()
	return w.ResponseWriter.WriteString(data)
}

func (h *Handler) languages(c *gin.Context) {
	languages, err := h.listLanguages(c)
	if err != nil {
		h.internalError(c, err)
		return
	}
	items := make([]Language, 0, len(languages))
	for _, language := range languages {
		if language.IsEnabled {
			items = append(items, language)
		}
	}
	h.ok(c, gin.H{"items": items})
}

func (h *Handler) projectTypes(c *gin.Context) {
	query, message := ParseLibraryQuery(c.Request.URL.Query())
	if message != "" {
		h.fail(c, response.CodeValidationFailed, http.StatusBadRequest, message)
		return
	}
	locale, err := h.readLocale(c, query.Locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	items, err := h.content.ListPublicProjectTypes(c.Request.Context(), locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	h.ok(c, listData(items, locale))
}

// bootstrap 聚合首屏需要的语言与项目类型，减少前端并发请求。
func (h *Handler) bootstrap(c *gin.Context) {
	query, message := ParseLibraryQuery(c.Request.URL.Query())
	if message != "" {
		h.fail(c, response.CodeValidationFailed, http.StatusBadRequest, message)
		return
	}
	locale, err := h.readLocale(c, query.Locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	languages, err := h.listLanguages(c)
	if err != nil {
		h.internalError(c, err)
		return
	}
	enabled := make([]Language, 0, len(languages))
	for _, language := range languages {
		if language.IsEnabled {
			enabled = append(enabled, language)
		}
	}
	projectTypes, err := h.content.ListPublicProjectTypes(c.Request.Context(), locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	h.ok(c, gin.H{
		"languages":    enabled,
		"projectTypes": projectTypes,
		"locale":       locale,
	})
}

// catalog 把编辑器素材页签需要的材质、环境、灯光与素材合并成一次请求。
func (h *Handler) catalog(c *gin.Context) {
	query, locale, ok := h.readLibraryRequest(c)
	if !ok {
		return
	}
	ctx := c.Request.Context()
	materials, err := h.content.ListPublicMaterials(ctx, query, locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	environments, err := h.content.ListPublicEnvironments(ctx, query, locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	lights, err := h.content.ListPublicLights(ctx, query, locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	assets, err := h.content.ListPublicAssets(ctx, query, locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	h.ok(c, gin.H{
		"materials":    materials,
		"environments": environments,
		"lights":       lights,
		"assets":       assets,
		"locale":       locale,
	})
}

func (h *Handler) assets(c *gin.Context) {
	query, locale, ok := h.readLibraryRequest(c)
	if !ok {
		return
	}
	items, err := h.content.ListPublicAssets(c.Request.Context(), query, locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	h.ok(c, listData(items, locale))
}

func (h *Handler) materials(c *gin.Context) {
	query, locale, ok := h.readLibraryRequest(c)
	if !ok {
		return
	}
	items, err := h.content.ListPublicMaterials(c.Request.Context(), query, locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	h.ok(c, listData(items, locale))
}

func (h *Handler) environments(c *gin.Context) {
	query, locale, ok := h.readLibraryRequest(c)
	if !ok {
		return
	}
	items, err := h.content.ListPublicEnvironments(c.Request.Context(), query, locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	h.ok(c, listData(items, locale))
}

func (h *Handler) lights(c *gin.Context) {
	query, locale, ok := h.readLibraryRequest(c)
	if !ok {
		return
	}
	items, err := h.content.ListPublicLights(c.Request.Context(), query, locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	h.ok(c, listData(items, locale))
}

func (h *Handler) templates(c *gin.Context) {
	query, message := ParseSceneTemplateQuery(c.Request.URL.Query())
	if message != "" {
		h.fail(c, response.CodeValidationFailed, http.StatusBadRequest, message)
		return
	}
	locale, err := h.readLocale(c, query.Locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	items, err := h.content.ListPublicSceneTemplates(c.Request.Context(), query, locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	h.ok(c, listData(items, locale))
}

func (h *Handler) featured(c *gin.Context) {
	if h.content == nil {
		h.internalError(c, errors.New("public content store is not configured"))
		return
	}
	items, err := h.content.ListFeaturedPublicProjects(c.Request.Context())
	if err != nil {
		h.internalError(c, err)
		return
	}
	h.ok(c, gin.H{"items": items})
}

func (h *Handler) showcase(c *gin.Context) {
	slug := c.Param("slug")
	if len(slug) == 0 || len(slug) > 160 || !slugPattern.MatchString(slug) {
		h.fail(c, response.CodeNotFound, http.StatusNotFound, "")
		return
	}
	locale, err := h.readLocale(c, c.Query("locale"))
	if err != nil {
		h.internalError(c, err)
		return
	}
	project, err := h.content.FindPublicProjectBySlug(c.Request.Context(), slug, locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	if project == nil {
		h.fail(c, response.CodeNotFound, http.StatusNotFound, "")
		return
	}
	h.ok(c, project)
}

func (h *Handler) shareStatus(c *gin.Context) {
	if h.content == nil {
		h.internalError(c, errors.New("public content store is not configured"))
		return
	}
	token := c.Param("token")
	if !tokenPattern.MatchString(token) {
		h.fail(c, response.CodeNotFound, http.StatusNotFound, "")
		return
	}
	status, err := h.content.GetPublicShareStatus(c.Request.Context(), token)
	if err != nil {
		h.internalError(c, err)
		return
	}
	switch status {
	case ShareStatusRevoked:
		h.fail(c, response.CodeShareRevoked, http.StatusGone, "分享链接已撤销或过期")
	case ShareStatusMissing:
		h.fail(c, response.CodeNotFound, http.StatusNotFound, "")
	default:
		h.ok(c, gin.H{"status": status})
	}
}

func (h *Handler) share(c *gin.Context) {
	token := c.Param("token")
	if !tokenPattern.MatchString(token) {
		h.fail(c, response.CodeNotFound, http.StatusNotFound, "")
		return
	}
	locale, err := h.readLocale(c, c.Query("locale"))
	if err != nil {
		h.internalError(c, err)
		return
	}
	result, err := h.content.FindPublicProjectByShareToken(c.Request.Context(), token, locale)
	if err != nil {
		h.internalError(c, err)
		return
	}
	if result.Status == ShareStatusRevoked {
		h.fail(c, response.CodeShareRevoked, http.StatusGone, "分享链接已撤销或过期")
		return
	}
	if result.Status != ShareStatusOK || result.Showcase == nil {
		h.fail(c, response.CodeNotFound, http.StatusNotFound, "")
		return
	}

	if h.audits == nil {
		log.Printf("[snap3d-api] failed to write audit log: audit store is not configured")
	} else if err := h.audits.WriteAudit(c.Request.Context(), AuditEntry{
		Action:     "showcase_share_view",
		TargetType: "project",
		TargetID:   result.Showcase.ID,
		IP:         readClientIP(c),
		UserAgent:  optionalHeader(c, "User-Agent"),
	}); err != nil {
		log.Printf("[snap3d-api] failed to write audit log: %v", err)
	}
	h.ok(c, result.Showcase)
}

func (h *Handler) model(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		h.fail(c, response.CodeNotFound, http.StatusNotFound, "")
		return
	}
	if h.models == nil {
		h.internalError(c, errors.New("model store is not configured"))
		return
	}
	asset, err := h.models.FindAssetModelByID(c.Request.Context(), id)
	if err != nil {
		h.internalError(c, err)
		return
	}
	if asset != nil {
		h.ok(c, asset)
		return
	}
	model, err := h.models.FindProjectModelByID(c.Request.Context(), id)
	if err != nil {
		h.internalError(c, err)
		return
	}
	if model == nil {
		h.fail(c, response.CodeNotFound, http.StatusNotFound, "模型不存在或已被删除")
		return
	}
	h.ok(c, model)
}

func (h *Handler) readLibraryRequest(c *gin.Context) (LibraryQuery, string, bool) {
	query, message := ParseLibraryQuery(c.Request.URL.Query())
	if message != "" {
		h.fail(c, response.CodeValidationFailed, http.StatusBadRequest, message)
		return query, "", false
	}
	locale, err := h.readLocale(c, query.Locale)
	if err != nil {
		h.internalError(c, err)
		return query, "", false
	}
	return query, locale, true
}

func (h *Handler) readLocale(c *gin.Context, requested string) (string, error) {
	languages, err := h.listLanguages(c)
	if err != nil {
		return "", err
	}
	return ResolveContentLocale(requested, c.GetHeader("Accept-Language"), languages), nil
}

func (h *Handler) listLanguages(c *gin.Context) ([]Language, error) {
	if h.content == nil {
		return nil, errors.New("public content store is not configured")
	}
	return h.content.ListLanguages(c.Request.Context())
}

func (h *Handler) ok(c *gin.Context, data any) {
	c.JSON(http.StatusOK, response.OKAt(data, h.now()))
}

func (h *Handler) fail(c *gin.Context, code, status int, message string) {
	if message == "" {
		c.JSON(status, response.LocalizedFailAt(code, c.GetHeader("Accept-Language"), nil, h.now()))
		return
	}
	c.JSON(status, response.FailAt(code, message, nil, h.now()))
}

func (h *Handler) internalError(c *gin.Context, err error) {
	log.Printf("[snap3d-api] public request failed: %v", err)
	h.fail(c, response.CodeInternalError, http.StatusInternalServerError, "")
}

func listData[T any](items []T, locale string) gin.H {
	if items == nil {
		items = []T{}
	}
	return gin.H{"items": items, "locale": locale}
}

func readClientIP(c *gin.Context) string {
	forwarded := c.GetHeader("X-Forwarded-For")
	if forwarded != "" {
		first := strings.TrimSpace(strings.SplitN(forwarded, ",", 2)[0])
		if first != "" {
			return first
		}
		return "unknown"
	}
	if ip := c.GetHeader("X-Real-IP"); ip != "" {
		return ip
	}
	return "unknown"
}

func optionalHeader(c *gin.Context, name string) *string {
	value := c.GetHeader(name)
	if value == "" {
		return nil
	}
	return &value
}
