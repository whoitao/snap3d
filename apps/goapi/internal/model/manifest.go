package model

import (
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"strings"
	"unicode/utf16"
)

type mat4 [16]float64

type transformInfo struct {
	position [3]float64
	rotation [4]float64
	scale    [3]float64
}

var identityMatrix = mat4{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}

// InspectManifest 校验模型并提取可实例化的 mesh 节点、世界变换和面数。
func InspectManifest(data []byte, format Format) (ManifestInfo, error) {
	info, err := InspectBytes(data, format)
	if err != nil {
		return ManifestInfo{}, err
	}
	manifest := ManifestInfo{
		Format:        format,
		TriangleCount: info.TriangleCount,
		VertexCount:   info.VertexCount,
		MeshCount:     info.MeshCount,
	}

	if format == FormatGLB || format == FormatGLTF {
		var raw any
		if format == FormatGLB {
			raw, err = readGLBJSON(data)
		} else {
			err = json.Unmarshal([]byte(decodeText(data)), &raw)
		}
		if err == nil {
			document, documentErr := readGLTFDocument(raw)
			if documentErr != nil {
				return ManifestInfo{}, documentErr
			}
			if nodes := extractGLTFMeshNodes(document); len(nodes) > 0 {
				manifest.Nodes = nodes
				return manifest, nil
			}
		}
	}

	manifest.Nodes = []MeshNodeInfo{{
		MeshKey:       "mesh_1",
		Name:          strings.ToUpper(string(format)),
		Position:      [3]float64{0, 0, 0},
		Rotation:      [4]float64{0, 0, 0, 1},
		Scale:         [3]float64{1, 1, 1},
		TriangleCount: info.TriangleCount,
	}}
	return manifest, nil
}

func extractGLTFMeshNodes(document gltfDocument) []MeshNodeInfo {
	nodes, _ := document["nodes"].([]any)
	result := make([]MeshNodeInfo, 0)
	if len(nodes) == 0 {
		return result
	}

	used := make(map[string]struct{})
	visited := make(map[int]bool)
	meshIndex := 0

	var visit func(float64, mat4)
	visit = func(indexValue float64, parent mat4) {
		index, ok := validArrayIndex(indexValue, len(nodes))
		if !ok || visited[index] {
			return
		}
		node, ok := nodes[index].(map[string]any)
		if !ok {
			return
		}
		visited[index] = true
		world := multiplyMatrix(parent, nodeMatrix(node))

		if meshIndexValue, ok := node["mesh"].(float64); ok {
			meshes, _ := document["meshes"].([]any)
			if meshPosition, valid := validArrayIndex(meshIndexValue, len(meshes)); valid {
				mesh, meshOK := meshes[meshPosition].(map[string]any)
				if meshOK {
					primitives, _ := mesh["primitives"].([]any)
					baseName := firstNonEmptyName(mesh["name"], node["name"])
					if baseName == "" {
						baseName = fmt.Sprintf("mesh_%d", meshIndex+1)
					}
					for primitiveIndex, primitiveValue := range primitives {
						primitive, _ := primitiveValue.(map[string]any)
						name := baseName
						if len(primitives) > 1 {
							name = fmt.Sprintf("%s_%d", baseName, primitiveIndex)
						}
						transform := decomposeMatrix(world)
						result = append(result, MeshNodeInfo{
							MeshKey:       deriveMeshKey(name, used, meshIndex),
							Name:          truncateUTF16(name, 120),
							Position:      transform.position,
							Rotation:      transform.rotation,
							Scale:         transform.scale,
							TriangleCount: primitiveTriangles(document, primitive),
						})
						meshIndex++
					}
					if len(primitives) == 0 {
						meshIndex++
					}
				}
			}
		}

		if children, ok := node["children"].([]any); ok {
			for _, child := range children {
				if childIndex, ok := child.(float64); ok {
					visit(childIndex, world)
				}
			}
		}
	}

	for _, root := range gltfRootIndices(document, nodes) {
		visit(root, identityMatrix)
	}
	for index := range nodes {
		if !visited[index] {
			visit(float64(index), identityMatrix)
		}
	}
	return result
}

func gltfRootIndices(document gltfDocument, nodes []any) []float64 {
	sceneIndex := float64(0)
	if value, ok := document["scene"].(float64); ok && value >= 0 {
		sceneIndex = value
	}
	scenes, _ := document["scenes"].([]any)
	if index, ok := validArrayIndex(sceneIndex, len(scenes)); ok {
		if scene, ok := scenes[index].(map[string]any); ok {
			if sceneNodes, ok := scene["nodes"].([]any); ok {
				roots := make([]float64, 0, len(sceneNodes))
				for _, value := range sceneNodes {
					if index, ok := value.(float64); ok {
						roots = append(roots, index)
					}
				}
				return roots
			}
		}
	}

	roots := make([]float64, 0, len(nodes))
	for index := range nodes {
		isChild := false
		for _, nodeValue := range nodes {
			node, _ := nodeValue.(map[string]any)
			children, _ := node["children"].([]any)
			for _, child := range children {
				if childIndex, ok := child.(float64); ok && childIndex == float64(index) {
					isChild = true
					break
				}
			}
			if isChild {
				break
			}
		}
		if !isChild {
			roots = append(roots, float64(index))
		}
	}
	return roots
}

func validArrayIndex(index float64, length int) (int, bool) {
	if math.IsNaN(index) || math.IsInf(index, 0) || math.Trunc(index) != index || index < 0 || index >= float64(length) {
		return 0, false
	}
	return int(index), true
}

func firstNonEmptyName(values ...any) string {
	for _, value := range values {
		if name, ok := value.(string); ok {
			if trimmed := trimSpace(name); trimmed != "" {
				return trimmed
			}
		}
	}
	return ""
}

func multiplyMatrix(a, b mat4) mat4 {
	var out mat4
	for column := 0; column < 4; column++ {
		for row := 0; row < 4; row++ {
			value := float64(0)
			for k := 0; k < 4; k++ {
				value += a[k*4+row] * b[column*4+k]
			}
			out[column*4+row] = value
		}
	}
	return out
}

func nodeMatrix(node map[string]any) mat4 {
	if values, ok := node["matrix"].([]any); ok && len(values) == 16 {
		var matrix mat4
		valid := true
		for index, value := range values {
			number, ok := value.(float64)
			if !ok {
				valid = false
				break
			}
			matrix[index] = number
		}
		if valid {
			return matrix
		}
	}

	translation := [3]float64{}
	rotation := [4]float64{0, 0, 0, 1}
	scale := [3]float64{1, 1, 1}
	if values, ok := node["translation"].([]any); ok && len(values) == 3 {
		for index, value := range values {
			if number, ok := value.(float64); ok {
				translation[index] = number
			}
		}
	}
	if values, ok := node["rotation"].([]any); ok && len(values) == 4 {
		for index, value := range values {
			if number, ok := value.(float64); ok {
				rotation[index] = number
			} else {
				rotation[index] = 0
			}
		}
	}
	if values, ok := node["scale"].([]any); ok && len(values) == 3 {
		for index, value := range values {
			if number, ok := value.(float64); ok {
				scale[index] = number
			} else {
				scale[index] = 1
			}
		}
	}

	x, y, z, w := rotation[0], rotation[1], rotation[2], rotation[3]
	sx, sy, sz := scale[0], scale[1], scale[2]
	xx, yy, zz := x*x, y*y, z*z
	xy, xz, yz := x*y, x*z, y*z
	wx, wy, wz := w*x, w*y, w*z
	return mat4{
		(1 - 2*(yy+zz)) * sx,
		2 * (xy + wz) * sx,
		2 * (xz - wy) * sx,
		0,
		2 * (xy - wz) * sy,
		(1 - 2*(xx+zz)) * sy,
		2 * (yz + wx) * sy,
		0,
		2 * (xz + wy) * sz,
		2 * (yz - wx) * sz,
		(1 - 2*(xx+yy)) * sz,
		0,
		translation[0], translation[1], translation[2], 1,
	}
}

func decomposeMatrix(matrix mat4) transformInfo {
	sx := math.Hypot(math.Hypot(matrix[0], matrix[1]), matrix[2])
	sy := math.Hypot(math.Hypot(matrix[4], matrix[5]), matrix[6])
	sz := math.Hypot(math.Hypot(matrix[8], matrix[9]), matrix[10])
	if sx == 0 || math.IsNaN(sx) {
		sx = 1
	}
	if sy == 0 || math.IsNaN(sy) {
		sy = 1
	}
	if sz == 0 || math.IsNaN(sz) {
		sz = 1
	}

	determinant := matrix[0]*(matrix[5]*matrix[10]-matrix[6]*matrix[9]) -
		matrix[4]*(matrix[1]*matrix[10]-matrix[2]*matrix[9]) +
		matrix[8]*(matrix[1]*matrix[6]-matrix[2]*matrix[5])
	sign := float64(1)
	if determinant < 0 {
		sign = -1
	}

	r00 := matrix[0] / (sx * sign)
	r01 := matrix[1] / (sx * sign)
	r02 := matrix[2] / (sx * sign)
	r10 := matrix[4] / sy
	r11 := matrix[5] / sy
	r12 := matrix[6] / sy
	r20 := matrix[8] / sz
	r21 := matrix[9] / sz
	r22 := matrix[10] / sz

	trace := r00 + r11 + r22
	x, y, z, w := float64(0), float64(0), float64(0), float64(1)
	switch {
	case trace > 0:
		s := math.Sqrt(trace+1) * 2
		w = s / 4
		x = (r21 - r12) / s
		y = (r02 - r20) / s
		z = (r10 - r01) / s
	case r00 > r11 && r00 > r22:
		s := math.Sqrt(1+r00-r11-r22) * 2
		w = (r21 - r12) / s
		x = s / 4
		y = (r01 + r10) / s
		z = (r02 + r20) / s
	case r11 > r22:
		s := math.Sqrt(1+r11-r00-r22) * 2
		w = (r02 - r20) / s
		x = (r01 + r10) / s
		y = s / 4
		z = (r12 + r21) / s
	default:
		s := math.Sqrt(1+r22-r00-r11) * 2
		w = (r10 - r01) / s
		x = (r02 + r20) / s
		y = (r12 + r21) / s
		z = s / 4
	}

	length := math.Hypot(math.Hypot(x, y), math.Hypot(z, w))
	if length == 0 || math.IsNaN(length) {
		length = 1
	}
	return transformInfo{
		position: [3]float64{matrix[12], matrix[13], matrix[14]},
		rotation: [4]float64{x / length, y / length, z / length, w / length},
		scale:    [3]float64{sx * sign, sy, sz},
	}
}

var (
	meshKeyWhitespace = regexp.MustCompile(`\s+`)
	meshKeyInvalid    = regexp.MustCompile(`[^\w\x{4e00}-\x{9fa5}.-]`)
)

func deriveMeshKey(base string, used map[string]struct{}, index int) string {
	normalized := meshKeyWhitespace.ReplaceAllString(trimSpace(base), "_")
	normalized = meshKeyInvalid.ReplaceAllString(normalized, "")
	normalized = truncateUTF16(normalized, 100)
	root := normalized
	if root == "" {
		root = fmt.Sprintf("mesh_%d", index+1)
	}
	if _, exists := used[root]; !exists {
		used[root] = struct{}{}
		return root
	}

	suffix := 2
	for {
		candidate := fmt.Sprintf("%s#%d", root, suffix)
		if _, exists := used[candidate]; !exists {
			key := truncateUTF16(candidate, 120)
			used[key] = struct{}{}
			return key
		}
		suffix++
	}
}

func primitiveTriangles(document gltfDocument, primitive map[string]any) int {
	mode := primitiveMode(primitive)
	if mode != 4 && mode != 5 {
		return 0
	}
	if indices := accessorCount(document, primitive["indices"]); indices > 0 {
		return indices / 3
	}
	return primitivePositionCount(document, primitive) / 3
}

func truncateUTF16(value string, limit int) string {
	units := utf16.Encode([]rune(value))
	if len(units) <= limit {
		return value
	}
	return string(utf16.Decode(units[:limit]))
}
