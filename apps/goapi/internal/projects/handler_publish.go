package projects

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/response"
)

func (h *Handler) uploadThumbnail(c *gin.Context) {
	id := validID(c)
	if id == "" {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	project, err := h.store.FindMeta(c.Request.Context(), id, h.user(c).ID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if project == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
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
		fail(c, h.now, http.StatusUnsupportedMediaType, response.CodeUnsupportedFormat, "仅支持 PNG / JPEG / WebP", map[string]string{"file": "仅支持 PNG / JPEG / WebP"}, nil)
		return
	}
	if len(form.Data) > 4*1024*1024 {
		h.failBody(c, fieldError("file", "封面不能超过 4 MB"))
		return
	}
	path, err := h.storage.UploadProjectCover(id, form.Data, form.ContentType)
	if err != nil {
		internalWithMessage(c, h.now, err, "封面上传失败")
		return
	}
	success(c, h.now, http.StatusCreated, gin.H{"path": path})
}

func (h *Handler) publishProject(c *gin.Context) {
	id := validID(c)
	if id == "" {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	user := h.user(c)
	project, err := h.store.Find(c.Request.Context(), id, user.ID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if project == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	object, bodyErr := readObject(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	input, bodyErr := parsePublish(object)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	if result := checkSceneCapabilities(c, project.Scene); result != nil {
		h.failCheck(c, *result)
		return
	}
	if input.ThumbnailSet && input.ThumbnailURL != nil {
		normalized, ok := normalizeCoverPath(*input.ThumbnailURL)
		if !ok {
			h.failBody(c, fieldError("thumbnailUrl", "封面路径不合法"))
			return
		}
		input.ThumbnailURL = &normalized
	}
	compensate := func() {
		if !input.ThumbnailSet || input.ThumbnailURL == nil || h.storage == nil {
			return
		}
		path := *input.ThumbnailURL
		if !strings.HasPrefix(path, "covers/projects/"+id+"/") {
			return
		}
		referenced, err := h.store.ThumbnailReferenced(c.Request.Context(), path)
		if err == nil && !referenced {
			_ = h.storage.RemoveProjectCover(path)
		}
	}
	if gate := sceneVersionGate(project.Scene, h.writeVersion); gate != nil {
		compensate()
		h.failVersionGate(c, *gate, true)
		return
	}
	if strings.TrimSpace(project.Name) == "" {
		compensate()
		h.failBody(c, fieldError("name", "项目名称不能为空"))
		return
	}
	projectType, err := h.content.FindProjectTypeByID(c.Request.Context(), project.ProjectTypeID, "")
	if err != nil {
		compensate()
		internal(c, h.now, err)
		return
	}
	if projectType == nil {
		compensate()
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	catalog, err := h.models.ProjectModelCatalog(c.Request.Context(), id)
	if err != nil {
		compensate()
		internal(c, h.now, err)
		return
	}
	if checked := guardProjectScene(project.Scene, projectType, response.ResolveLocale(c.GetHeader("Accept-Language")), "publish", h.writeVersion, catalog); checked != nil {
		compensate()
		h.failCheck(c, *checked)
		return
	}
	if !visibleMesh(project.Scene) {
		compensate()
		fail(c, h.now, http.StatusConflict, response.CodeInvalidState, "发布需要至少 1 个可见网格对象", map[string]string{"scene": "请先添加并显示至少一个网格对象"}, nil)
		return
	}
	published, err := h.store.Publish(c.Request.Context(), project, user.ID, input.Visibility, input.ThumbnailURL, input.ThumbnailSet)
	if err != nil {
		compensate()
		internal(c, h.now, err)
		return
	}
	if published == nil {
		compensate()
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	shares, _, err := h.store.ListShares(c.Request.Context(), id, user.ID)
	if err != nil {
		compensate()
		internal(c, h.now, err)
		return
	}
	if len(shares) == 0 {
		share, reason, err := h.store.CreateShare(c.Request.Context(), id, user.ID, nil)
		if err == nil && reason == "" {
			shares = []Share{share}
		} else if err != nil {
			compensate()
			internal(c, h.now, err)
			return
		}
	}
	if len(shares) == 0 {
		compensate()
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeQuotaExceeded, "无法创建分享链接", nil, nil)
		return
	}
	share := shares[0]
	success(c, h.now, http.StatusOK, gin.H{"project": published, "share": share, "showcaseUrl": share.URL, "modelStats": projectModelStats(project.Scene, catalog)})
}
