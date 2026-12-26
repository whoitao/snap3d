package model

import (
	"encoding/binary"
	"encoding/json"
	"math"
)

type gltfDocument map[string]any

var maxIntValue = int(^uint(0) >> 1)

func inspectGLTF(data []byte) (FileInfo, error) {
	var raw any
	if err := json.Unmarshal([]byte(decodeText(data)), &raw); err != nil {
		return FileInfo{}, validationError(CodeDamaged, "glTF 文件不是合法 JSON")
	}
	document, err := readGLTFDocument(raw)
	if err != nil {
		return FileInfo{}, err
	}
	return validateGLTFDocument(document)
}

func inspectGLB(data []byte) (FileInfo, error) {
	raw, err := readGLBJSON(data)
	if err != nil {
		return FileInfo{}, err
	}
	document, err := readGLTFDocument(raw)
	if err != nil {
		return FileInfo{}, err
	}
	return validateGLTFDocument(document)
}

func readGLBJSON(data []byte) (any, error) {
	if len(data) < 20 {
		return nil, validationError(CodeDamaged, "GLB 文件过短")
	}
	if binary.LittleEndian.Uint32(data[0:4]) != 0x46546c67 {
		return nil, validationError(CodeDamaged, "不是合法的 GLB 文件")
	}
	if binary.LittleEndian.Uint32(data[4:8]) != 2 {
		return nil, validationError(CodeDamaged, "仅支持 glTF 2.0 格式")
	}
	if uint64(binary.LittleEndian.Uint32(data[8:12])) > uint64(len(data)) {
		return nil, validationError(CodeDamaged, "GLB 长度字段超出文件大小")
	}

	chunkLength := binary.LittleEndian.Uint32(data[12:16])
	chunkType := binary.LittleEndian.Uint32(data[16:20])
	if chunkType != 0x4e4f534a || chunkLength == 0 || uint64(20)+uint64(chunkLength) > uint64(len(data)) {
		return nil, validationError(CodeDamaged, "GLB 缺少 JSON 数据块")
	}
	var raw any
	chunk := data[20 : 20+int(chunkLength)]
	if err := json.Unmarshal([]byte(decodeText(chunk)), &raw); err != nil {
		return nil, validationError(CodeDamaged, "GLB JSON 数据块无法解析")
	}
	return raw, nil
}

func readGLTFDocument(raw any) (gltfDocument, error) {
	if raw == nil {
		return nil, validationError(CodeDamaged, "glTF 文档不是合法 JSON 对象")
	}
	document, ok := raw.(map[string]any)
	if !ok {
		if _, isArray := raw.([]any); isArray {
			return nil, validationError(CodeDamaged, "glTF 缺少 asset.version")
		}
		return nil, validationError(CodeDamaged, "glTF 文档不是合法 JSON 对象")
	}
	asset, ok := document["asset"].(map[string]any)
	if !ok {
		return nil, validationError(CodeDamaged, "glTF 缺少 asset.version")
	}
	if _, ok := asset["version"].(string); !ok {
		return nil, validationError(CodeDamaged, "glTF 缺少 asset.version")
	}
	return document, nil
}

func validateGLTFDocument(document gltfDocument) (FileInfo, error) {
	if required, ok := document["extensionsRequired"].([]any); ok {
		for _, value := range required {
			extension, ok := value.(string)
			if !ok {
				continue
			}
			switch extension {
			case "KHR_draco_mesh_compression":
				return FileInfo{}, validationError(CodeDraco, "暂不支持 Draco 压缩模型，请导出未压缩的 GLB/glTF")
			case "EXT_meshopt_compression":
				return FileInfo{}, validationError(CodeMeshopt, "暂不支持 Meshopt 压缩模型，请导出未压缩的 GLB/glTF")
			case "KHR_texture_basisu":
				return FileInfo{}, validationError(CodeKTX2, "暂不支持 KTX2 纹理，请改用普通 PNG/JPEG 纹理")
			}
		}
	}

	if animations, ok := document["animations"].([]any); ok && len(animations) > 0 {
		return FileInfo{}, validationError(CodeAnimations, "暂不支持带动画的模型")
	}
	if skins, ok := document["skins"].([]any); ok && len(skins) > 0 {
		return FileInfo{}, validationError(CodeSkinning, "暂不支持带骨骼/蒙皮的模型")
	}

	if buffers, ok := document["buffers"].([]any); ok {
		for _, value := range buffers {
			buffer, ok := value.(map[string]any)
			if !ok {
				continue
			}
			if uri, ok := buffer["uri"].(string); ok && len(uri) > 0 && !hasDataURIPrefix(uri) {
				return FileInfo{}, validationError(
					CodeExternalResource,
					"不支持引用外部 .bin 的 glTF，请使用 GLB 或内嵌资源 glTF",
				)
			}
		}
	}
	if images, ok := document["images"].([]any); ok {
		for _, value := range images {
			image, ok := value.(map[string]any)
			if !ok {
				continue
			}
			if uri, ok := image["uri"].(string); ok && len(uri) > 0 && !hasDataURIPrefix(uri) {
				return FileInfo{}, validationError(
					CodeExternalResource,
					"不支持引用外部贴图的 glTF，请使用 GLB 或内嵌资源 glTF",
				)
			}
		}
	}

	info := FileInfo{}
	meshes, _ := document["meshes"].([]any)
	info.MeshCount = len(meshes)
	for _, meshValue := range meshes {
		mesh, _ := meshValue.(map[string]any)
		primitives, _ := mesh["primitives"].([]any)
		for _, primitiveValue := range primitives {
			primitive, _ := primitiveValue.(map[string]any)
			mode := primitiveMode(primitive)
			if mode == 0 || mode == 1 {
				continue
			}

			positions := primitivePositionCount(document, primitive)
			indices := accessorCount(document, primitive["indices"])
			if indices > 0 {
				if mode == 4 || mode == 5 {
					addCount(&info.TriangleCount, indices/3)
				}
			} else if mode == 4 || mode == 5 {
				addCount(&info.TriangleCount, positions/3)
			}
			addCount(&info.VertexCount, positions)
		}
	}
	return info, nil
}

func hasDataURIPrefix(uri string) bool {
	return len(uri) >= 5 && uri[:5] == "data:"
}

func primitiveMode(primitive map[string]any) float64 {
	if mode, ok := primitive["mode"].(float64); ok {
		return mode
	}
	return 4
}

func primitivePositionCount(document gltfDocument, primitive map[string]any) int {
	attributes, ok := primitive["attributes"].(map[string]any)
	if !ok {
		return 0
	}
	if _, ok := attributes["POSITION"].(float64); !ok {
		return 0
	}
	return accessorCount(document, attributes["POSITION"])
}

func accessorCount(document gltfDocument, indexValue any) int {
	index, ok := indexValue.(float64)
	if !ok || math.IsNaN(index) || math.IsInf(index, 0) || math.Trunc(index) != index || index < 0 {
		return 0
	}
	accessors, ok := document["accessors"].([]any)
	if !ok || index >= float64(len(accessors)) {
		return 0
	}
	accessor, ok := accessors[int(index)].(map[string]any)
	if !ok {
		return 0
	}
	count, ok := accessor["count"].(float64)
	if !ok || math.IsNaN(count) || math.IsInf(count, 0) || count <= 0 {
		return 0
	}
	if count >= float64(maxIntValue) {
		return maxIntValue
	}
	return int(count)
}

func addCount(total *int, value int) {
	if value > 0 && *total > maxIntValue-value {
		*total = maxIntValue
		return
	}
	*total += value
}
