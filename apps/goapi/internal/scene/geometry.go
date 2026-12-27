package scene

import (
	"math"
)

type geometryParam struct {
	Default float64
	Min     float64
	Max     float64
	Integer bool
}

type geometrySpec struct {
	Kind     string
	Params   map[string]geometryParam
	Openings bool
	Profile  bool
	Series   bool
	Fastener bool
}

func length(value float64) geometryParam {
	return geometryParam{Default: value, Min: 0.0001, Max: 10000}
}
func count(value float64, min, max float64) geometryParam {
	return geometryParam{Default: value, Min: min, Max: max, Integer: true}
}
func scalar(value, min, max float64) geometryParam {
	return geometryParam{Default: value, Min: min, Max: max}
}

var geometrySpecs = map[string]geometrySpec{
	"box":                  {Kind: "primitive", Params: map[string]geometryParam{"width": length(1), "height": length(1), "depth": length(1)}},
	"wedge":                {Kind: "primitive", Openings: true, Params: map[string]geometryParam{"width": length(1), "height": length(1), "depth": length(1), "uvRotation": scalar(0, -180, 180)}},
	"sphere":               {Kind: "primitive", Params: map[string]geometryParam{"radius": length(0.5), "widthSegments": count(32, 3, 128), "heightSegments": count(16, 2, 128)}},
	"cylinder":             {Kind: "primitive", Params: map[string]geometryParam{"radiusTop": length(0.5), "radiusBottom": length(0.5), "height": length(1), "radialSegments": count(32, 3, 128)}},
	"cone":                 {Kind: "primitive", Params: map[string]geometryParam{"radius": length(0.5), "height": length(1), "arcAngle": scalar(360, 15, 360), "radialSegments": count(32, 3, 128)}},
	"torus":                {Kind: "primitive", Params: map[string]geometryParam{"radius": length(0.5), "tube": length(0.2), "radialSegments": count(16, 3, 64), "tubularSegments": count(64, 3, 256)}},
	"plane":                {Kind: "primitive", Params: map[string]geometryParam{"width": length(1), "height": length(1)}},
	"capsule":              {Kind: "primitive", Params: map[string]geometryParam{"radius": length(0.3), "length": length(0.6), "capSegments": count(8, 1, 64), "radialSegments": count(16, 3, 128)}},
	"roundedBox":           {Kind: "primitive", Params: map[string]geometryParam{"width": length(1), "height": length(1), "depth": length(1), "radius": length(0.08), "segments": count(4, 1, 16)}},
	"trapezoidWall":        {Kind: "primitive", Openings: true, Params: map[string]geometryParam{"width": length(4), "leftAngle": scalar(75, 15, 165), "rightAngle": scalar(75, 15, 165), "height": length(2.5), "depth": length(0.2), "uvRotation": scalar(0, -180, 180)}},
	"cylinderWall":         {Kind: "primitive", Openings: true, Params: map[string]geometryParam{"radius": scalar(2.5, 0.05, 100), "height": scalar(2.5, 0.1, 50), "thickness": scalar(0.2, 0.02, 2), "arcAngle": scalar(360, 15, 360), "archSegments": count(16, 4, 64)}},
	"dome":                 {Kind: "primitive", Params: map[string]geometryParam{"radius": scalar(2.5, 0.05, 100), "height": scalar(1.5, 0.05, 50), "thickness": scalar(0.12, 0.02, 2), "topRadius": scalar(0, 0, 100), "arcAngle": scalar(360, 15, 360), "radialSegments": count(64, 3, 128)}},
	"hyperbolicParaboloid": {Kind: "procedural", Params: map[string]geometryParam{"width": length(1), "depth": length(1), "height": length(0.5), "uSegments": count(24, 4, 128), "vSegments": count(24, 2, 128)}},
	"hyperboloidOneSheet":  {Kind: "procedural", Params: map[string]geometryParam{"radius": length(0.5), "height": length(1), "radialSegments": count(32, 3, 128), "heightSegments": count(16, 2, 128)}},
	"hyperboloidTwoSheet":  {Kind: "procedural", Params: map[string]geometryParam{"radius": length(0.35), "height": length(1.2), "radialSegments": count(32, 3, 128), "heightSegments": count(12, 2, 128)}},
	"helicoid":             {Kind: "procedural", Params: map[string]geometryParam{"radius": length(0.6), "height": length(1), "turns": scalar(1.5, 0.25, 8), "radialSegments": count(32, 3, 128), "heightSegments": count(24, 2, 128)}},
	"surfaceOfRevolution":  {Kind: "procedural", Profile: true, Params: map[string]geometryParam{"radius": length(0.5), "height": length(1), "radialSegments": count(32, 3, 128), "heightSegments": count(16, 2, 128)}},
	"threadedFastener":     {Kind: "procedural", Fastener: true, Params: map[string]geometryParam{"diameter": length(8), "pitch": length(1.25), "length": scalar(30, 0, 10000), "threadLength": scalar(22, 0, 10000), "radialSegments": count(24, 6, 64), "segmentsPerTurn": count(8, 2, 24), "acrossFlats": scalar(0, 0, 10000), "nutHeight": scalar(0, 0, 10000), "washerInner": scalar(0, 0, 10000), "washerOuter": scalar(0, 0, 10000), "washerThickness": scalar(0, 0, 10000)}},
	"involuteGear":         {Kind: "procedural", Params: map[string]geometryParam{"module": scalar(2, 0.0001, 5), "teeth": count(20, 8, 80), "pressureAngle": scalar(20, 10, 25), "faceWidth": scalar(10, 0.0001, 30), "bore": scalar(0, 0, 500), "keywayWidth": scalar(0, 0, 100), "keywayDepth": scalar(0, 0, 100), "helixAngle": scalar(0, -45, 45), "samplesPerFlank": count(8, 8, 32)}},
	"rack":                 {Kind: "procedural", Params: map[string]geometryParam{"module": scalar(2, 0.0001, 5), "teeth": count(20, 4, 80), "pressureAngle": scalar(20, 10, 25), "height": scalar(10, 0.0001, 100), "thickness": scalar(6, 0.0001, 20), "samplesPerFlank": count(8, 8, 32)}},
	"sprocket":             {Kind: "procedural", Params: map[string]geometryParam{"pitch": scalar(12.7, 0.0001, 50), "teeth": count(18, 9, 80), "rollerDiameter": scalar(7.75, 0.0001, 30), "thickness": scalar(6, 0.0001, 20), "bore": scalar(0, 0, 200)}},
	"shaft":                {Kind: "procedural", Params: map[string]geometryParam{"diameter": scalar(20, 0.0001, 500), "length": scalar(100, 0.0001, 5000), "chamfer": scalar(0, 0, 100), "radialSegments": count(32, 8, 64)}},
	"extrusionProfile":     {Kind: "procedural", Series: true, Params: map[string]geometryParam{"size": scalar(20, 0.0001, 500), "length": scalar(500, 0.0001, 1500), "capStart": count(1, 0, 1), "capEnd": count(1, 0, 1)}},
	"bearing":              {Kind: "procedural", Params: map[string]geometryParam{"bore": scalar(8, 0.0001, 200), "outerDiameter": scalar(22, 0.0001, 500), "width": scalar(7, 0.0001, 100), "ballCount": count(8, 6, 30), "ballDiameter": scalar(3.5, 0.0001, 60)}},
	"wall":                 {Kind: "procedural", Openings: true, Params: map[string]geometryParam{"width": scalar(4, 0.1, 100), "height": scalar(3, 0.1, 50), "thickness": scalar(0.2, 0.02, 2), "archSegments": count(16, 4, 64)}},
}

func (v *sceneValidator) validateGeometry(value any, path string, v3 bool) {
	geometry, ok := object(value)
	if !ok {
		v.add(path, "Invalid input: expected object, received "+typeName(value))
		return
	}
	kind, _ := geometry["kind"].(string)
	shape, _ := geometry["shape"].(string)
	if kind == "" {
		if spec, exists := geometrySpecs[shape]; exists && spec.Kind == "primitive" {
			kind = "primitive"
			geometry["kind"] = kind
		}
	}
	switch kind {
	case "primitive", "procedural":
		if kind == "procedural" && !v3 {
			v.add(path+".kind", "v2 不支持 procedural 几何")
			return
		}
		v.validateShapeGeometry(geometry, path, kind, shape)
	case "custom":
		if !v3 {
			v.add(path+".kind", "v2 不支持 custom 几何")
			return
		}
		v.validateCustomGeometry(geometry, path)
	case "model":
		if !v3 {
			v.add(path+".kind", "v2 不支持 model 几何")
			return
		}
		v.exactKeys(geometry, path, []string{"kind", "modelId", "meshKey"})
		v.validateID(geometry, "modelId", path+".modelId", uuidPattern, "modelId 必须是 UUID")
		v.validateString(geometry, "meshKey", path+".meshKey", 1, 120, true)
	case "sweep":
		if !v3 {
			v.add(path+".kind", "v2 不支持 sweep 几何")
			return
		}
		v.validateSweepGeometry(geometry, path)
	default:
		v.add(path+".kind", "几何类型不合法")
	}
}

func (v *sceneValidator) validateShapeGeometry(geometry map[string]any, path, kind, shape string) {
	spec, exists := geometrySpecs[shape]
	if !exists || spec.Kind != kind {
		v.add(path+".shape", "几何形状不合法")
		return
	}
	allowed := []string{"kind", "shape", "params"}
	if spec.Openings {
		allowed = append(allowed, "openings")
	}
	if spec.Profile {
		allowed = append(allowed, "profile")
	}
	if spec.Series {
		allowed = append(allowed, "series")
	}
	if spec.Fastener {
		allowed = append(allowed, "partType", "headType", "threadGrade")
	}
	v.exactKeys(geometry, path, allowed)
	params, ok := object(geometry["params"])
	if !ok {
		v.add(path+".params", "Invalid input: expected object, received "+typeName(geometry["params"]))
		return
	}
	keys := make([]string, 0, len(spec.Params))
	for key := range spec.Params {
		keys = append(keys, key)
	}
	v.exactKeys(params, path+".params", keys)
	for key, rule := range spec.Params {
		if _, exists := params[key]; !exists {
			params[key] = rule.Default
		}
		v.validateNumber(params, key, path+".params."+key, rule.Min, rule.Max, rule.Integer)
	}
	if openings, exists := geometry["openings"]; exists {
		items, ok := array(openings)
		if !ok || len(items) > 18 {
			v.add(path+".openings", "墙体洞口必须是至多 18 项的数组")
		}
	}
	if spec.Profile {
		if profile, exists := geometry["profile"]; exists && !enum(profile, "vase", "lampshade", "bowl") {
			v.add(path+".profile", "旋转体轮廓不合法")
		}
	}
	if spec.Series {
		if series, exists := geometry["series"]; exists && !enum(series, "2020", "3030", "4040") {
			v.add(path+".series", "型材系列不合法")
		}
	}
	if spec.Fastener {
		if value, exists := geometry["partType"]; exists && !enum(value, "bolt", "screw", "setScrew", "stud", "nut", "washer") {
			v.add(path+".partType", "紧固件类型不合法")
		}
		if value, exists := geometry["headType"]; exists && !enum(value, "hex", "socket", "pan", "countersunk", "set") {
			v.add(path+".headType", "紧固件头型不合法")
		}
		if value, exists := geometry["threadGrade"]; exists && !enum(value, "L0", "L1") {
			v.add(path+".threadGrade", "螺纹等级不合法")
		}
	}
}

func (v *sceneValidator) validateCustomGeometry(geometry map[string]any, path string) {
	v.exactKeys(geometry, path, []string{"kind", "positions", "indices", "uvs", "normals", "source"})
	positions, positionsOK := array(geometry["positions"])
	indices, indicesOK := array(geometry["indices"])
	if !positionsOK || len(positions) == 0 || len(positions)%3 != 0 || len(positions) > 180000 {
		v.add(path+".positions", "positions 长度必须是 3 的倍数且至少一个顶点")
	}
	if !indicesOK || len(indices) == 0 || len(indices)%3 != 0 || len(indices) > 60000 {
		v.add(path+".indices", "indices 长度必须是 3 的倍数且至少一个三角面")
	}
	vertexCount := len(positions) / 3
	for _, values := range [][]any{positions, indices} {
		for _, value := range values {
			if _, ok := number(value); !ok {
				v.add(path, "自定义几何数组只能包含数值")
				break
			}
		}
	}
	if indicesOK && positionsOK {
		for index, value := range indices {
			parsed, ok := integer(value)
			if !ok || parsed < 0 || parsed >= vertexCount {
				v.add(path+".indices."+itoa(index), "顶点索引超出范围")
				break
			}
		}
	}
	if uvs, exists := geometry["uvs"]; exists {
		values, ok := array(uvs)
		if !ok || len(values) != vertexCount*2 {
			v.add(path+".uvs", "uvs 长度必须等于顶点数 × 2")
		}
	}
	if normals, exists := geometry["normals"]; exists {
		values, ok := array(normals)
		if !ok || len(values) != vertexCount*3 {
			v.add(path+".normals", "normals 长度必须等于顶点数 × 3")
		}
	}
}

func (v *sceneValidator) validateSweepGeometry(geometry map[string]any, path string) {
	v.exactKeys(geometry, path, []string{"kind", "shape", "points", "radius", "radialSegments", "tubularSegments", "curve", "closed"})
	if geometry["shape"] != "sweep" {
		v.add(path+".shape", "sweep 几何 shape 必须为 sweep")
	}
	points, ok := array(geometry["points"])
	if !ok || len(points) < 2 || len(points) > 32 {
		v.add(path+".points", "扫掠路径必须包含 2–32 个点")
	} else {
		for index, point := range points {
			v.validateNumberArray(point, path+".points."+itoa(index), 3, math.Inf(-1), math.Inf(1), false)
		}
	}
	fillMissing(geometry, map[string]any{"radius": 0.01, "radialSegments": 8, "tubularSegments": 48, "curve": "catmullrom", "closed": false})
	v.validateNumber(geometry, "radius", path+".radius", math.SmallestNonzeroFloat64, 10, false)
	v.validateNumber(geometry, "radialSegments", path+".radialSegments", 3, 32, true)
	v.validateNumber(geometry, "tubularSegments", path+".tubularSegments", 2, 256, true)
	if !enum(geometry["curve"], "catmullrom", "polyline") {
		v.add(path+".curve", "扫掠曲线模式不合法")
	}
	v.validateBool(geometry, "closed", path+".closed")
}

func estimateGeometry(geometry map[string]any) (string, int, string) {
	shape, _ := geometry["shape"].(string)
	spec, exists := geometrySpecs[shape]
	if !exists {
		return shape, 100000, "unknown"
	}
	params, _ := object(geometry["params"])
	value := func(key string) float64 {
		parsed, ok := number(params[key])
		if !ok {
			return spec.Params[key].Default
		}
		return parsed
	}
	countValue := func(key string) int { return maxInt(1, int(math.Floor(value(key)))) }
	openings := 0
	arches := 0
	if items, ok := array(geometry["openings"]); ok {
		openings = minInt(18, len(items))
		for _, item := range items {
			opening, _ := object(item)
			if opening["shape"] == "arch" {
				arches++
			} else if opening["shape"] == "circle" {
				arches += 2
			}
		}
		if arches > openings*2 {
			arches = openings * 2
		}
	}
	triangles := 0
	source := "exact"
	switch shape {
	case "box":
		triangles = 12
	case "wedge":
		triangles = 8
		if openings > 0 {
			triangles = 8 + 20*openings + 64*arches
		}
	case "sphere":
		triangles = countValue("widthSegments") * (countValue("heightSegments") - 1) * 2
	case "cylinder":
		segments := countValue("radialSegments")
		caps, sides := 0, 0
		if value("radiusTop") > 0 {
			caps += segments
			sides++
		}
		if value("radiusBottom") > 0 {
			caps += segments
			sides++
		}
		triangles = segments*sides + caps
	case "cone":
		triangles = countValue("radialSegments") * 2
	case "torus":
		triangles = countValue("radialSegments") * countValue("tubularSegments") * 2
	case "plane":
		triangles = 2
	case "capsule":
		triangles = countValue("radialSegments") * (4*countValue("capSegments") + 2)
	case "roundedBox":
		segments := countValue("segments")
		triangles = 12 * (2*segments + 1) * (2*segments + 1)
	case "trapezoidWall":
		triangles = 12
		if openings > 0 {
			triangles = 12 + 20*openings + 64*arches
		}
	case "cylinderWall":
		slices := minInt(72, maxInt(8, int(math.Ceil(math.Min(360, math.Max(15, value("arcAngle")))/5))))
		triangles = 16*slices - 4
		if openings > 0 {
			segments := minInt(64, maxInt(4, int(math.Floor(value("archSegments")))))
			triangles = (12 + 20*openings + 4*segments*arches) * slices
		}
	case "dome":
		points := 35
		segments := countValue("radialSegments")
		triangles = segments * (points - 1) * 2
		if value("arcAngle") < 360 {
			triangles += 2 * (points - 3)
		}
	case "hyperbolicParaboloid":
		triangles = countValue("uSegments") * countValue("vSegments") * 2
	case "hyperboloidOneSheet", "helicoid", "surfaceOfRevolution":
		triangles = countValue("radialSegments") * countValue("heightSegments") * 2
	case "hyperboloidTwoSheet":
		triangles = countValue("radialSegments") * countValue("heightSegments") * 4
	case "wall":
		segments := minInt(64, maxInt(4, int(math.Floor(value("archSegments")))))
		triangles = 12 + 20*openings + 4*segments*arches
	default:
		// 机械类由专用 plan 精确求值；独立 Scene 包采用保守预算上界。
		triangles, source = 100000, "estimate"
	}
	return shape, triangles, source
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}
func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
