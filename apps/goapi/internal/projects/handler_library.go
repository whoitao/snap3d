package projects

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/content"
	"github.com/whoitao/snap3d/apps/goapi/internal/response"
)

var thumbnailDataURL = regexp.MustCompile(`^data:(image/(?:webp|png|jpeg));base64,([A-Za-z0-9+/=]+)$`)

func decodeThumbnail(value string) ([]byte, string, *BodyError) {
	match := thumbnailDataURL.FindStringSubmatch(value)
	if match == nil {
		return nil, "", fieldError("thumbnail", "缩略图必须是 WebP / PNG / JPEG 的 base64 data URL")
	}
	data, err := base64.StdEncoding.DecodeString(match[2])
	if err != nil || len(data) == 0 {
		return nil, "", fieldError("thumbnail", "缩略图内容为空")
	}
	if len(data) > 32*1024 {
		return nil, "", fieldError("thumbnail", "缩略图不能超过 32 KB")
	}
	detected := ""
	if len(data) >= 4 && data[0] == 0x89 && data[1] == 0x50 && data[2] == 0x4e && data[3] == 0x47 {
		detected = "image/png"
	} else if len(data) >= 3 && data[0] == 0xff && data[1] == 0xd8 && data[2] == 0xff {
		detected = "image/jpeg"
	} else if len(data) >= 12 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WEBP" {
		detected = "image/webp"
	}
	if detected == "" || detected != match[1] {
		return nil, "", fieldError("thumbnail", "缩略图格式与内容不一致")
	}
	return data, detected, nil
}

type projectTypeLimits struct {
	AssetCategories []struct {
		Key string `json:"key"`
	} `json:"assetCategories"`
	SceneLimits struct {
		MaxNodes     int `json:"maxNodes"`
		MaxTriangles int `json:"maxTriangles"`
	} `json:"sceneLimits"`
}

func (h *Handler) createUserAsset(c *gin.Context) {
	object, bodyErr := readObject(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	input, bodyErr := parseUserAsset(object)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	var decoded any
	if json.Unmarshal(input.Geometry, &decoded) != nil {
		h.failBody(c, fieldError("geometry", "Invalid input"))
		return
	}
	geometry, parseErr := content.ParseGeometry(decoded)
	if parseErr != nil {
		h.failBody(c, bodyError(parseErr.Message, parseErr.Fields))
		return
	}
	if geometry.Kind != "composite" {
		h.failBody(c, fieldError("geometry", "Invalid input: expected composite geometry"))
		return
	}
	user := h.user(c)
	project, err := h.store.FindMeta(c.Request.Context(), input.ProjectID, user.ID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if project == nil {
		exists, err := h.store.Exists(c.Request.Context(), input.ProjectID)
		if err != nil {
			internal(c, h.now, err)
			return
		}
		if exists {
			fail(c, h.now, http.StatusForbidden, response.CodeForbidden, "", nil, nil)
		} else {
			fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		}
		return
	}
	projectType, err := h.content.FindProjectTypeByID(c.Request.Context(), project.ProjectTypeID, "")
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if projectType == nil {
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, "项目类型不存在", nil, nil)
		return
	}
	var config projectTypeLimits
	_ = json.Unmarshal(projectType.Config, &config)
	if len(config.AssetCategories) > 0 {
		allowed := false
		for _, category := range config.AssetCategories {
			allowed = allowed || category.Key == input.Category
		}
		if !allowed {
			fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, "分类不属于当前项目类型", map[string]string{"category": "分类不属于当前项目类型"}, nil)
			return
		}
	}
	var modelGeometry struct {
		Nodes []struct {
			Type     string `json:"type"`
			Geometry struct {
				Kind    string `json:"kind"`
				ModelID string `json:"modelId"`
			} `json:"geometry"`
		} `json:"nodes"`
	}
	_ = json.Unmarshal(input.Geometry, &modelGeometry)
	for _, node := range modelGeometry.Nodes {
		if node.Type != "mesh" || node.Geometry.Kind != "model" {
			continue
		}
		manifest, err := h.assetModels.FindAssetModelManifest(c.Request.Context(), node.Geometry.ModelID)
		if err != nil {
			internal(c, h.now, err)
			return
		}
		if manifest == nil {
			message := "项目私有模型不能直接存为素材，请先上传为公共模型素材"
			fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, message, map[string]string{"geometry": message}, nil)
			return
		}
	}
	nodes, triangles := content.ComputeGeometryMetrics(input.Geometry)
	if config.SceneLimits.MaxNodes > 0 && nodes > config.SceneLimits.MaxNodes {
		message := "节点数量不能超过 " + strings.TrimSpace(jsonNumber(config.SceneLimits.MaxNodes))
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, message, map[string]string{"geometry": message}, nil)
		return
	}
	if config.SceneLimits.MaxTriangles > 0 && triangles > config.SceneLimits.MaxTriangles {
		message := "三角面不能超过 " + strings.TrimSpace(jsonNumber(config.SceneLimits.MaxTriangles))
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, message, map[string]string{"geometry": message}, nil)
		return
	}
	var uploaded *string
	if input.Thumbnail != nil {
		data, mime, bodyErr := decodeThumbnail(*input.Thumbnail)
		if bodyErr != nil {
			fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, bodyErr.Message, bodyErr.Fields, nil)
			return
		}
		path, err := h.storage.UploadPublicImage("thumbnails", data, mime, 32*1024)
		if err != nil {
			internalWithMessage(c, h.now, err, "缩略图上传失败")
			return
		}
		uploaded = &path
	}
	locale, err := h.content.ResolveLocale(c.Request.Context(), "", c.GetHeader("Accept-Language"))
	if err != nil {
		internal(c, h.now, err)
		return
	}
	created, err := h.content.CreateUserAsset(c.Request.Context(), content.UserAssetInput{OwnerID: user.ID, ProjectTypeID: project.ProjectTypeID, Name: input.Name, Description: input.Description, Category: input.Category, Geometry: input.Geometry, ThumbnailURL: uploaded}, locale)
	if err != nil {
		if uploaded != nil {
			_ = h.storage.RemovePublicImage(*uploaded, "thumbnails")
		}
		internalWithMessage(c, h.now, err, "素材保存失败")
		return
	}
	success(c, h.now, http.StatusCreated, created)
}

func jsonNumber(value int) string {
	encoded, _ := json.Marshal(value)
	return string(encoded)
}

func (h *Handler) listUserAssets(c *gin.Context) {
	query, bodyErr := parseUserAssetQuery(c.Request.URL.Query())
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	locale, err := h.content.ResolveLocale(c.Request.Context(), "", c.GetHeader("Accept-Language"))
	if err != nil {
		internal(c, h.now, err)
		return
	}
	items, total, err := h.content.ListUserAssets(c.Request.Context(), h.user(c).ID, query, locale)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	success(c, h.now, http.StatusOK, gin.H{"items": items, "pagination": pagination(query.Page, query.Limit, total)})
}
