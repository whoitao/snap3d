package model

import (
	"encoding/binary"
	"fmt"
	"regexp"
	"strings"
	"unicode"
)

// Format 是服务端支持的模型文件格式。
type Format string

const (
	FormatGLB  Format = "glb"
	FormatGLTF Format = "gltf"
	FormatOBJ  Format = "obj"
	FormatSTL  Format = "stl"
)

// ErrorCode 与 Node 的 ModelErrorCode 保持一致。
type ErrorCode string

const (
	CodeFormat           ErrorCode = "format"
	CodeDamaged          ErrorCode = "damaged"
	CodeDraco            ErrorCode = "draco"
	CodeMeshopt          ErrorCode = "meshopt"
	CodeKTX2             ErrorCode = "ktx2"
	CodeExternalResource ErrorCode = "external_resource"
	CodeAnimations       ErrorCode = "animations"
	CodeSkinning         ErrorCode = "skinning"
	CodeTriangles        ErrorCode = "triangles"
	CodeQuota            ErrorCode = "quota"
	CodeTooLarge         ErrorCode = "too_large"
)

const MaxTriangles = 150_000

// ValidationError 是可由上传路由直接映射为 422 响应的模型校验错误。
type ValidationError struct {
	Code    ErrorCode `json:"code"`
	Message string    `json:"message"`
}

func (e *ValidationError) Error() string {
	return e.Message
}

// FileInfo 是模型整体的轻量统计。
type FileInfo struct {
	TriangleCount int `json:"triangleCount"`
	VertexCount   int `json:"vertexCount"`
	MeshCount     int `json:"meshCount"`
}

// MeshNodeInfo 描述 manifest 中可单独实例化的一个 mesh primitive。
type MeshNodeInfo struct {
	MeshKey       string     `json:"meshKey"`
	Name          string     `json:"name"`
	Position      [3]float64 `json:"position"`
	Rotation      [4]float64 `json:"rotation"`
	Scale         [3]float64 `json:"scale"`
	TriangleCount int        `json:"triangleCount"`
}

// ManifestInfo 的 JSON 结构与 Node 保存的 asset model manifest 一致。
type ManifestInfo struct {
	Format        Format         `json:"format"`
	TriangleCount int            `json:"triangleCount"`
	VertexCount   int            `json:"vertexCount"`
	MeshCount     int            `json:"meshCount"`
	Nodes         []MeshNodeInfo `json:"nodes"`
}

func validationError(code ErrorCode, message string) *ValidationError {
	return &ValidationError{Code: code, Message: message}
}

// DetectFormat 按扩展名优先、MIME 兜底识别格式；无法识别时返回空 Format。
func DetectFormat(filename, mime string) Format {
	name := strings.ToLower(strings.TrimSpace(filename))
	extension := name
	if index := strings.LastIndexByte(name, '.'); index >= 0 {
		extension = name[index+1:]
	}
	switch extension {
	case "glb":
		return FormatGLB
	case "gltf":
		return FormatGLTF
	case "obj":
		return FormatOBJ
	case "stl":
		return FormatSTL
	}

	switch strings.ToLower(strings.TrimSpace(mime)) {
	case "model/gltf-binary":
		return FormatGLB
	case "model/gltf+json", "application/json":
		return FormatGLTF
	case "model/stl":
		return FormatSTL
	case "text/plain":
		return FormatOBJ
	default:
		return ""
	}
}

// InspectBytes 校验模型并统计三角面、顶点和 mesh，不解析完整几何数据。
func InspectBytes(data []byte, format Format) (FileInfo, error) {
	if len(data) == 0 {
		return FileInfo{}, validationError(CodeDamaged, "模型文件为空")
	}

	var (
		info FileInfo
		err  error
	)
	switch format {
	case FormatGLB:
		info, err = inspectGLB(data)
	case FormatGLTF:
		info, err = inspectGLTF(data)
	case FormatOBJ:
		info, err = inspectOBJ(data)
	case FormatSTL:
		info, err = inspectSTL(data)
	default:
		return FileInfo{}, validationError(CodeFormat, "不支持的模型格式")
	}
	if err != nil {
		return FileInfo{}, err
	}
	if info.TriangleCount > MaxTriangles {
		return FileInfo{}, validationError(
			CodeTriangles,
			fmt.Sprintf("模型三角面 %d 超过上限 %d", info.TriangleCount, MaxTriangles),
		)
	}
	return info, nil
}

var (
	objVertexPattern = regexp.MustCompile(`(?m)^\s*v\s+`)
	stlSolidPattern  = regexp.MustCompile(`(?i)solid\s`)
	stlFacetPattern  = regexp.MustCompile(`(?i)facet\s+normal`)
)

func inspectOBJ(data []byte) (FileInfo, error) {
	text := decodeText(data)
	if !objVertexPattern.MatchString(text) {
		return FileInfo{}, validationError(CodeDamaged, "OBJ 中没有顶点数据")
	}

	info := FileInfo{}
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	for _, line := range lines {
		trimmed := trimSpace(line)
		switch {
		case strings.HasPrefix(trimmed, "v "):
			info.VertexCount++
		case strings.HasPrefix(trimmed, "f "):
			parts := strings.Fields(trimmed)
			if len(parts)-1 >= 3 {
				info.TriangleCount += len(parts) - 3
			}
		case strings.HasPrefix(trimmed, "g ") || strings.HasPrefix(trimmed, "o "):
			info.MeshCount++
		}
	}
	if info.TriangleCount == 0 {
		return FileInfo{}, validationError(CodeDamaged, "OBJ 中没有可用的三角面")
	}
	if info.MeshCount == 0 {
		info.MeshCount = 1
	}
	return info, nil
}

func inspectSTL(data []byte) (FileInfo, error) {
	if len(data) < 15 {
		return FileInfo{}, validationError(CodeDamaged, "STL 文件过短")
	}
	if len(data) >= 84 {
		count := binary.LittleEndian.Uint32(data[80:84])
		if count > 0 && uint64(84)+uint64(count)*50 == uint64(len(data)) {
			return FileInfo{
				TriangleCount: int(count),
				VertexCount:   int(count) * 3,
				MeshCount:     1,
			}, nil
		}
	}

	text := decodeText(data)
	if !stlSolidPattern.MatchString(text) && !stlFacetPattern.MatchString(text) {
		return FileInfo{}, validationError(CodeDamaged, "不是合法的二进制或 ASCII STL")
	}
	count := len(stlFacetPattern.FindAllStringIndex(text, -1))
	if count == 0 {
		return FileInfo{}, validationError(CodeDamaged, "STL 中没有三角面")
	}
	return FileInfo{TriangleCount: count, VertexCount: count * 3, MeshCount: 1}, nil
}

func decodeText(data []byte) string {
	return strings.ToValidUTF8(string(data), "\uFFFD")
}

func trimSpace(value string) string {
	return strings.TrimFunc(value, func(r rune) bool {
		return unicode.IsSpace(r) || r == '\uFEFF'
	})
}
