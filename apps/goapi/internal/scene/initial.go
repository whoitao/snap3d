package scene

import (
	"encoding/json"
	"math"
	"time"
)

const (
	defaultCameraID   = "cam_main0000000"
	defaultMaterialID = "mat_default0000"
)

// CreateInitial 创建新项目的 v2 底稿。教育类型优先使用 DefaultScene，
// 否则回退到代码内置的“地球自转”模板；传入 now 可得到确定性输出。
func CreateInitial(projectType ProjectType, now ...time.Time) json.RawMessage {
	if projectType.Code == "education" {
		if template, ok := decodeObject(projectType.DefaultScene); ok && len(template) > 0 {
			return append(json.RawMessage(nil), projectType.DefaultScene...)
		}
		return educationEarthInitial(projectType, initialTime(now))
	}
	return encode(defaultScene(projectType, initialTime(now)))
}

func initialTime(value []time.Time) time.Time {
	if len(value) > 0 {
		return value[0]
	}
	return time.Now()
}

func defaultScene(projectType ProjectType, now time.Time) map[string]any {
	camera := readProjectConfig(projectType).DefaultCamera
	timestamp := now.UTC().Format("2006-01-02T15:04:05.000Z")
	return map[string]any{
		"schemaVersion": SchemaVersionV2,
		"meta": map[string]any{
			"appVersion": "0.1.0",
			"createdAt":  timestamp,
			"updatedAt":  timestamp,
		},
		"projectType": projectType.Code,
		"units":       "m",
		"environment": map[string]any{
			"environmentId": "studio.soft",
			"background": map[string]any{
				"type": "color", "color": "#0d1420", "from": "#0d1420", "to": "#1c2a3a",
			},
			"exposure": 1, "toneMapping": "ACESFilmic",
		},
		"materials": map[string]any{defaultMaterialID: defaultMaterial()},
		"nodes":     []any{cameraNode(camera)},
		"rendering": defaultRenderingV2(),
		"editor": map[string]any{
			"activeCameraId": defaultCameraID,
			"activeTool":     "translate",
			"space":          "world",
			"grid":           true,
			"snap":           map[string]any{"translate": 0.01, "rotate": 15, "scale": 0.1},
		},
	}
}

func defaultMaterial() map[string]any {
	return map[string]any{
		"name": "默认灰", "sourceMaterialId": nil,
		"baseColor": "#c9ced6", "metalness": 0.1, "roughness": 0.6, "opacity": 1,
		"emissive": "#000000", "emissiveIntensity": 0,
		"map": nil, "normalMap": nil, "roughnessMap": nil, "aoMap": nil,
		"metalnessMap": nil, "emissiveMap": nil, "alphaMap": nil,
		"mapRepeat": []any{1, 1}, "normalScale": []any{1, 1},
		"flatShading": false, "side": "double", "alphaTest": 0,
	}
}

func defaultRenderingV2() map[string]any {
	return map[string]any{
		"version": 1,
		"shadows": map[string]any{"enabled": true, "mapSize": 1024},
		"ground":  map[string]any{"enabled": true, "color": "#111a23", "size": 200},
	}
}

func identityTransform(position [3]float64) map[string]any {
	return map[string]any{
		"position": []any{position[0], position[1], position[2]},
		"rotation": []any{0, 0, 0, 1},
		"scale":    []any{1, 1, 1},
	}
}

func cameraNode(camera cameraConfig) map[string]any {
	return map[string]any{
		"id": defaultCameraID, "type": "camera", "name": "主相机", "parentId": nil,
		"transform": identityTransform(camera.Position),
		"camera": map[string]any{
			"kind": "perspective", "fov": camera.FOV, "near": 0.1, "far": 200,
			"target": []any{camera.Target[0], camera.Target[1], camera.Target[2]},
		},
		"visible": true, "locked": false,
	}
}

func educationEarthInitial(projectType ProjectType, now time.Time) json.RawMessage {
	scene := defaultScene(projectType, now)
	camera := cameraConfig{Position: [3]float64{1.5, 1.35, 1.9}, Target: [3]float64{0, 0.62, 0}, FOV: 38}
	scene["nodes"] = []any{cameraNode(camera)}
	scene["materials"] = educationMaterials()

	tiltID, globeID := "n_earthtilt01", "n_earthglobe1"
	nodes := []any{
		educationGroup(tiltID, "地轴倾角", [3]float64{0, 0.62, 0}, nil, rotationZ(23.5)),
		educationGroup(globeID, "地球（自转）", [3]float64{}, tiltID, [4]float64{0, 0, 0, 1}),
		educationMesh("n_earthsphere1", "地球球体", globeID, [3]float64{}, sphereGeometry(0.5, 48, 32), "mat_eduearth001"),
	}
	landPositions := [][3]float64{{0.407, 0.235, 0}, {-0.08, 0.082, 0.456}, {0.338, -0.161, 0.284}, {-0.166, 0.332, -0.288}, {0.192, -0.27, -0.333}, {-0.405, 0.041, -0.234}}
	landScales := [][3]float64{{0.3, 0.09, 0.26}, {0.34, 0.1, 0.28}, {0.26, 0.08, 0.22}, {0.28, 0.09, 0.24}, {0.24, 0.08, 0.2}, {0.22, 0.08, 0.2}}
	for index := range landPositions {
		mesh := educationMesh("n_earthland"+twoDigits(index+1), "陆地 "+itoa(index+1), globeID, landPositions[index], sphereGeometry(1, 24, 14), "mat_eduland0001")
		mesh["transform"].(map[string]any)["scale"] = []any{landScales[index][0], landScales[index][1], landScales[index][2]}
		mesh["castShadow"] = false
		nodes = append(nodes, mesh)
	}
	axis := educationMesh("n_earthaxis001", "地轴", tiltID, [3]float64{}, cylinderGeometry(0.007, 1.36, 12), "mat_eduaxis0001")
	axis["castShadow"] = false
	nodes = append(nodes, axis)
	nodes = append(nodes,
		educationMesh("n_earthaxistip", "北极标记", tiltID, [3]float64{0, 0.72, 0}, coneGeometry(0.032, 0.08), "mat_eduequator1"),
	)
	equator := educationMesh("n_earthequator", "赤道", tiltID, [3]float64{}, torusGeometry(0.505, 0.006, 10, 96), "mat_eduequator1")
	equator["transform"].(map[string]any)["rotation"] = quaternionValues(rotationX(90))
	equator["castShadow"] = false
	ground := educationMesh("n_earthground1", "参考地面", "", [3]float64{}, planeGeometry(3, 3), "mat_eduground01")
	ground["transform"].(map[string]any)["rotation"] = quaternionValues(rotationX(-90))
	ground["castShadow"] = false
	light := map[string]any{
		"id": "n_earthlight01", "type": "light", "name": "太阳光", "parentId": nil,
		"transform": identityTransform([3]float64{3, 3.6, 2.6}),
		"light":     map[string]any{"kind": "directional", "color": "#ffffff", "intensity": 2.6, "target": []any{0, 0.62, 0}, "castShadow": true},
		"visible":   true, "locked": false,
	}
	nodes = append(nodes, equator, ground, light)
	scene["nodes"] = append(scene["nodes"].([]any), nodes...)
	scene["animation"] = map[string]any{
		"duration": 12, "loop": true,
		"tracks": []any{map[string]any{"nodeId": globeID, "property": "rotation", "keyframes": spinKeyframes(12)}},
	}
	return encode(scene)
}

func educationMaterials() map[string]any {
	definitions := []struct {
		id, name, baseColor, emissive           string
		metalness, roughness, emissiveIntensity float64
	}{
		{"mat_eduproton01", "质子", "#e2574c", "#000000", 0.1, 0.42, 0},
		{"mat_eduneutron1", "中子", "#9aa5b1", "#000000", 0.1, 0.5, 0},
		{"mat_eduelectrn1", "电子", "#42a5f5", "#1565c0", 0.1, 0.28, 0.35},
		{"mat_eduorbit01", "电子层", "#90caf9", "#64b5f6", 0.1, 0.4, 0.2},
		{"mat_edubattery1", "电池外壳", "#f9a825", "#000000", 0.1, 0.45, 0},
		{"mat_edubulb0001", "灯泡", "#fff6cc", "#ffd95e", 0.1, 0.18, 1.6},
		{"mat_eduwire0001", "导线", "#b87333", "#000000", 0.8, 0.35, 0},
		{"mat_eduswitch01", "开关", "#546e7a", "#000000", 0.1, 0.6, 0},
		{"mat_eduboard001", "实验底板", "#2e7d32", "#000000", 0.1, 0.8, 0},
		{"mat_eduearth001", "地球", "#1e88e5", "#000000", 0.1, 0.55, 0},
		{"mat_eduland0001", "陆地", "#43a047", "#000000", 0.1, 0.7, 0},
		{"mat_eduaxis0001", "地轴", "#eceff1", "#000000", 0.3, 0.4, 0},
		{"mat_eduequator1", "赤道", "#ef5350", "#c62828", 0.1, 0.4, 0.25},
		{"mat_edudnaback1", "螺旋骨架", "#8e24aa", "#000000", 0.1, 0.4, 0},
		{"mat_edudnaat001", "碱基 A", "#ef5350", "#000000", 0.1, 0.45, 0},
		{"mat_edudnata001", "碱基 T", "#ffb300", "#000000", 0.1, 0.45, 0},
		{"mat_edudnagc001", "碱基 G", "#26a69a", "#000000", 0.1, 0.45, 0},
		{"mat_edudnacg001", "碱基 C", "#42a5f5", "#000000", 0.1, 0.45, 0},
		{"mat_edupoint001", "定点", "#e53935", "#000000", 0.1, 0.4, 0},
		{"mat_eduline0001", "辅助线", "#1e88e5", "#000000", 0.1, 0.5, 0},
		{"mat_edulocus001", "轨迹圆", "#43a047", "#2e7d32", 0.1, 0.45, 0.2},
		{"mat_eduground01", "参考面", "#cfd8dc", "#000000", 0.1, 0.92, 0},
	}
	result := make(map[string]any, len(definitions))
	for _, definition := range definitions {
		material := defaultMaterial()
		material["name"] = definition.name
		material["baseColor"] = definition.baseColor
		material["emissive"] = definition.emissive
		material["metalness"] = definition.metalness
		material["roughness"] = definition.roughness
		material["emissiveIntensity"] = definition.emissiveIntensity
		result[definition.id] = material
	}
	orbit, _ := object(result["mat_eduorbit01"])
	orbit["opacity"] = 0.55
	return result
}

func educationGroup(id, name string, position [3]float64, parentID any, rotation [4]float64) map[string]any {
	return map[string]any{"id": id, "type": "group", "name": name, "parentId": parentID, "transform": map[string]any{"position": vectorValues(position), "rotation": quaternionValues(rotation), "scale": []any{1, 1, 1}}, "visible": true, "locked": false}
}

func educationMesh(id, name, parentID string, position [3]float64, geometry map[string]any, materialID string) map[string]any {
	var parent any
	if parentID != "" {
		parent = parentID
	}
	return map[string]any{"id": id, "type": "mesh", "name": name, "parentId": parent, "transform": identityTransform(position), "geometry": geometry, "materialId": materialID, "visible": true, "locked": false, "castShadow": true, "receiveShadow": true}
}

func sphereGeometry(radius float64, widthSegments, heightSegments int) map[string]any {
	return map[string]any{"kind": "primitive", "shape": "sphere", "params": map[string]any{"radius": radius, "widthSegments": widthSegments, "heightSegments": heightSegments}}
}
func cylinderGeometry(radius, height float64, segments int) map[string]any {
	return map[string]any{"kind": "primitive", "shape": "cylinder", "params": map[string]any{"radiusTop": radius, "radiusBottom": radius, "height": height, "radialSegments": segments}}
}
func coneGeometry(radius, height float64) map[string]any {
	return map[string]any{"kind": "primitive", "shape": "cone", "params": map[string]any{"radius": radius, "height": height, "arcAngle": 360, "radialSegments": 24}}
}
func torusGeometry(radius, tube float64, radial, tubular int) map[string]any {
	return map[string]any{"kind": "primitive", "shape": "torus", "params": map[string]any{"radius": radius, "tube": tube, "radialSegments": radial, "tubularSegments": tubular}}
}
func planeGeometry(width, height float64) map[string]any {
	return map[string]any{"kind": "primitive", "shape": "plane", "params": map[string]any{"width": width, "height": height}}
}
func vectorValues(value [3]float64) []any     { return []any{value[0], value[1], value[2]} }
func quaternionValues(value [4]float64) []any { return []any{value[0], value[1], value[2], value[3]} }
func rotationX(degrees float64) [4]float64 {
	half := degrees * math.Pi / 360
	return [4]float64{math.Sin(half), 0, 0, math.Cos(half)}
}
func rotationY(degrees float64) [4]float64 {
	half := degrees * math.Pi / 360
	return [4]float64{0, math.Sin(half), 0, math.Cos(half)}
}
func rotationZ(degrees float64) [4]float64 {
	half := degrees * math.Pi / 360
	return [4]float64{0, 0, math.Sin(half), math.Cos(half)}
}
func spinKeyframes(duration float64) []any {
	result := make([]any, 0, 9)
	for index := 0; index <= 8; index++ {
		result = append(result, map[string]any{"time": duration * float64(index) / 8, "value": quaternionValues(rotationY(45 * float64(index)))})
	}
	return result
}
func twoDigits(value int) string {
	if value < 10 {
		return "0" + itoa(value)
	}
	return itoa(value)
}
