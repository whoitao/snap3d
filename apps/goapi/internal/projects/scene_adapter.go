package projects

import (
	"encoding/json"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/content"
	domain "github.com/whoitao/snap3d/apps/goapi/internal/scene"
)

// clientCapabilitiesHeader 必须与 packages/scene 的 CLIENT_CAPABILITIES_HEADER 一致。
// HTTP 头名大小写不敏感，但多一个 -Scene- 就会读不到客户端的声明。
const clientCapabilitiesHeader = "X-Snap3D-Capabilities"

type sceneCheck struct {
	Status  int
	Code    int
	Message string
	Fields  map[string]string
	Budget  any
}

type versionGate struct {
	Current   int
	Supported int
}

func sceneProjectType(projectType *content.ProjectTypeView) domain.ProjectType {
	if projectType == nil {
		return domain.ProjectType{}
	}
	return domain.ProjectType{ID: projectType.ID, Code: projectType.Code, Unit: projectType.Unit, DisplayUnit: projectType.DisplayUnit, GridSize: projectType.GridSize, Config: projectType.Config, DefaultScene: projectType.DefaultScene}
}

func adaptSceneFailure(failure *domain.Failure) *sceneCheck {
	if failure == nil {
		return nil
	}
	var budget any
	if failure.Budget != nil {
		budget = failure.Budget
	}
	return &sceneCheck{Status: failure.Status, Code: failure.Code, Message: failure.Message, Fields: failure.Fields, Budget: budget}
}

func checkSceneCapabilities(c *gin.Context, raw json.RawMessage) *sceneCheck {
	if len(raw) == 0 {
		return nil
	}
	return adaptSceneFailure(domain.RejectMissingCapabilities(raw, c.GetHeader(clientCapabilitiesHeader)))
}

func sceneVersionGate(raw json.RawMessage, target int) *versionGate {
	gate := domain.DetectVersionGate(raw, target)
	if gate == nil {
		return nil
	}
	return &versionGate{Current: gate.CurrentVersion, Supported: gate.SupportedVersion}
}

func readSceneVersion(raw json.RawMessage) int {
	version, ok := domain.ReadSchemaVersion(raw)
	if !ok {
		return 1
	}
	return version
}

func validateProjectScene(raw json.RawMessage, projectType *content.ProjectTypeView, target int) (json.RawMessage, *sceneCheck) {
	result := domain.ValidateForType(raw, sceneProjectType(projectType), target)
	if !result.OK {
		return nil, adaptSceneFailure(result.Failure)
	}
	return result.Scene, nil
}

func initialProjectScene(projectType *content.ProjectTypeView, template json.RawMessage) json.RawMessage {
	value := sceneProjectType(projectType)
	if len(template) > 0 {
		value.DefaultScene = template
	}
	return domain.CreateInitial(value)
}

func sceneCatalog(catalog *ModelCatalog) domain.ModelCatalog {
	result := domain.ModelCatalog{Models: map[string]domain.ModelInfo{}}
	if catalog == nil {
		return result
	}
	for key, value := range catalog.Models {
		result.Models[key] = domain.ModelInfo{TriangleCount: value.TriangleCount, Bytes: int(value.Bytes), MeshCount: value.MeshCount}
	}
	files, bytes := catalog.Files, int(catalog.Bytes)
	result.Files, result.Bytes = &files, &bytes
	return result
}

func guardProjectScene(raw json.RawMessage, projectType *content.ProjectTypeView, locale, operation string, target int, catalog *ModelCatalog) *sceneCheck {
	result := domain.GuardForProjectType(raw, sceneProjectType(projectType), locale, operation, target, sceneCatalog(catalog))
	if !result.OK {
		return adaptSceneFailure(result.Failure)
	}
	return nil
}

func visibleMesh(raw json.RawMessage) bool { return domain.HasVisibleMesh(raw) }

func projectModelStats(raw json.RawMessage, catalog *ModelCatalog) domain.BudgetModelStats {
	// 发布响应只需要模型卷宗；空项目类型会退回 Scene 默认上限，不影响统计值。
	result := domain.ComputeBudget(raw, domain.BudgetLimits{}, sceneCatalog(catalog))
	return result.Totals.Models
}
