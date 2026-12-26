package scene

import "encoding/json"

const (
	SchemaVersionV2 = 2
	SchemaVersionV3 = 3

	DefaultMaxNodes         = 2000
	DefaultMaxTriangles     = 300000
	DefaultMaxShadowLights  = 8
	DefaultMaxBytes         = 2000000
	DefaultMaxCollections   = 100
	MaxLinkedExpansionNodes = 10000

	CodeInvalidState        = 40900
	CodeValidationFailed    = 40001
	CodeUpgradeRequired     = 40906
	CodeSceneBudgetExceeded = 42201

	OperationPublish = "publish"
	OperationRestore = "restore"
)

// ProjectType 是 Scene 领域需要的项目类型快照，避免依赖 content 包。
type ProjectType struct {
	ID           string          `json:"id"`
	Code         string          `json:"code"`
	Unit         string          `json:"unit"`
	DisplayUnit  string          `json:"displayUnit"`
	GridSize     float64         `json:"gridSize"`
	Config       json.RawMessage `json:"config"`
	DefaultScene json.RawMessage `json:"defaultScene"`
}

// VersionGate 表示原始场景版本高于调用方支持的版本。
type VersionGate struct {
	CurrentVersion   int `json:"currentVersion"`
	SupportedVersion int `json:"supportedVersion"`
}

// Failure 包含 HTTP 层映射所需的全部错误信息。
type Failure struct {
	Status  int                  `json:"status"`
	Code    int                  `json:"code"`
	Message string               `json:"message"`
	Fields  map[string]string    `json:"fields"`
	Budget  *BudgetFailureDetail `json:"budget,omitempty"`
}

// ValidationResult 是成功场景或结构校验失败的二选一结果。
type ValidationResult struct {
	OK      bool            `json:"ok"`
	Scene   json.RawMessage `json:"scene,omitempty"`
	Failure *Failure        `json:"failure,omitempty"`
}

// GuardResult 是成功场景及预算，或完整闸门失败的二选一结果。
type GuardResult struct {
	OK      bool            `json:"ok"`
	Scene   json.RawMessage `json:"scene,omitempty"`
	Budget  *BudgetResult   `json:"budget,omitempty"`
	Failure *Failure        `json:"failure,omitempty"`
}

// BudgetLimits 中 nil 表示对应指标不设上限。
type BudgetLimits struct {
	MaxNodes        *int
	MaxTriangles    *int
	MaxShadowLights *int
	MaxBytes        *int
}

// ModelInfo 是项目模型台账中供 Scene 预算使用的统计。
type ModelInfo struct {
	TriangleCount int `json:"triangleCount"`
	Bytes         int `json:"bytes"`
	MeshCount     int `json:"meshCount,omitempty"`
}

// ModelCatalog 是可选的项目模型台账；缺失模型按未知几何处理。
type ModelCatalog struct {
	Models map[string]ModelInfo `json:"models,omitempty"`
	Files  *int                 `json:"files,omitempty"`
	Bytes  *int                 `json:"bytes,omitempty"`
}

// BudgetModelStats 是预算响应中的模型卷宗统计。
type BudgetModelStats struct {
	Files     int `json:"files"`
	Bytes     int `json:"bytes"`
	Triangles int `json:"triangles"`
}

// BudgetTotals 与 Node SceneBudgetTotals 的 JSON 契约一致。
type BudgetTotals struct {
	Nodes        int              `json:"nodes"`
	Meshes       int              `json:"meshes"`
	Triangles    int              `json:"triangles"`
	Lights       int              `json:"lights"`
	ShadowLights int              `json:"shadowLights"`
	Bytes        *int             `json:"bytes"`
	Textures     int              `json:"textures"`
	Models       BudgetModelStats `json:"models"`
}

// BudgetNodeUsage 是单个有效网格的三角面明细。
type BudgetNodeUsage struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Shape     string `json:"shape"`
	Triangles int    `json:"triangles"`
	Source    string `json:"source"`
}

// BudgetViolation 描述一个超限指标。
type BudgetViolation struct {
	Metric     string   `json:"metric"`
	Value      int      `json:"value"`
	Limit      *int     `json:"limit"`
	NodeIDs    []string `json:"nodeIds"`
	Advice     string   `json:"advice"`
	Suggestion string   `json:"suggestion,omitempty"`
}

// BudgetResult 是完整预算体检结果。
type BudgetResult struct {
	OK                     bool              `json:"ok"`
	Totals                 BudgetTotals      `json:"totals"`
	Breakdown              []BudgetNodeUsage `json:"breakdown"`
	Violations             []BudgetViolation `json:"violations"`
	MissingMaterialNodeIDs []string          `json:"missingMaterialNodeIds"`
	MissingTextures        []string          `json:"missingTextures"`
}

// BudgetFailureDetail 是 422 响应中可序列化的预算明细。
type BudgetFailureDetail struct {
	Totals                 BudgetTotals      `json:"totals"`
	Violations             []BudgetViolation `json:"violations"`
	Nodes                  []BudgetNodeUsage `json:"nodes"`
	MissingMaterialNodeIDs []string          `json:"missingMaterialNodeIds"`
	MissingTextures        []string          `json:"missingTextures"`
}

type projectConfig struct {
	DefaultCamera cameraConfig
	Limits        BudgetLimits
}

type cameraConfig struct {
	Position [3]float64
	Target   [3]float64
	FOV      float64
}

type validationLimits struct {
	maxNodes        int
	maxShadowLights int
	maxBytes        int
}

type issue struct {
	path    string
	message string
}
