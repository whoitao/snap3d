package content

import (
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"
)

// BodyError 复刻 Node readJson 的首条错误与字段级错误。
type BodyError struct {
	Message string
	Fields  map[string]string
}

func (e *BodyError) Error() string { return e.Message }

func newBodyError(message string, fields map[string]string) *BodyError {
	return &BodyError{Message: message, Fields: fields}
}

func fieldError(field, message string) *BodyError {
	return newBodyError(field+": "+message, map[string]string{field: message})
}

func pathError(path, message string) *BodyError {
	if path == "" {
		return newBodyError(message, map[string]string{"_": message})
	}
	return newBodyError(path+": "+message, map[string]string{path: message})
}

const (
	lengthMin      = 0.0001
	lengthMax      = 10000.0
	wallOpeningMax = 18
)

type paramSpec struct {
	Key      string
	Kind     string // length / angle / count / number
	Min      float64
	Max      float64
	Integer  bool
	Required bool
	Default  float64
}

func lengthParam(key string, def float64) paramSpec {
	return paramSpec{Key: key, Kind: "length", Min: lengthMin, Max: lengthMax, Required: true, Default: def}
}

func lengthParamRange(key string, def, min, max float64) paramSpec {
	return paramSpec{Key: key, Kind: "length", Min: min, Max: max, Required: true, Default: def}
}

func countParam(key string, def float64, min, max float64) paramSpec {
	return paramSpec{Key: key, Kind: "count", Min: min, Max: max, Integer: true, Required: true, Default: def}
}

func angleParam(key string, def, min, max float64) paramSpec {
	return paramSpec{Key: key, Kind: "angle", Min: min, Max: max, Required: true, Default: def}
}

func scalarParam(key string, def, min, max float64) paramSpec {
	return paramSpec{Key: key, Kind: "number", Min: min, Max: max, Required: true, Default: def}
}

type shapeSpec struct {
	Kind           string
	Params         []paramSpec
	AllowOpenings  bool
	OpeningsBefore bool
	AllowSeries    bool
	AllowProfile   bool
	FastenerEnums  bool
}

var primitiveShapes = map[string]bool{
	"box": true, "wedge": true, "sphere": true, "cylinder": true, "cone": true,
	"torus": true, "plane": true, "capsule": true, "roundedBox": true,
	"trapezoidWall": true, "cylinderWall": true, "dome": true,
}

var shapeSpecs = map[string]shapeSpec{
	"box":           {Kind: "primitive", Params: []paramSpec{lengthParam("width", 1), lengthParam("height", 1), lengthParam("depth", 1)}},
	"wedge":         {Kind: "primitive", AllowOpenings: true, Params: []paramSpec{lengthParam("width", 1), lengthParam("height", 1), lengthParam("depth", 1), angleParam("uvRotation", 0, -180, 180)}},
	"sphere":        {Kind: "primitive", Params: []paramSpec{lengthParam("radius", 0.5), countParam("widthSegments", 32, 3, 128), countParam("heightSegments", 16, 2, 128)}},
	"cylinder":      {Kind: "primitive", Params: []paramSpec{lengthParam("radiusTop", 0.5), lengthParam("radiusBottom", 0.5), lengthParam("height", 1), countParam("radialSegments", 32, 3, 128)}},
	"cone":          {Kind: "primitive", Params: []paramSpec{lengthParam("radius", 0.5), lengthParam("height", 1), angleParam("arcAngle", 360, 15, 360), countParam("radialSegments", 32, 3, 128)}},
	"torus":         {Kind: "primitive", Params: []paramSpec{lengthParam("radius", 0.5), lengthParam("tube", 0.2), countParam("radialSegments", 16, 3, 64), countParam("tubularSegments", 64, 3, 256)}},
	"plane":         {Kind: "primitive", Params: []paramSpec{lengthParam("width", 1), lengthParam("height", 1)}},
	"capsule":       {Kind: "primitive", Params: []paramSpec{lengthParam("radius", 0.3), lengthParam("length", 0.6), countParam("capSegments", 8, 1, 64), countParam("radialSegments", 16, 3, 128)}},
	"roundedBox":    {Kind: "primitive", Params: []paramSpec{lengthParam("width", 1), lengthParam("height", 1), lengthParam("depth", 1), lengthParam("radius", 0.08), countParam("segments", 4, 1, 16)}},
	"trapezoidWall": {Kind: "primitive", AllowOpenings: true, Params: []paramSpec{lengthParam("width", 4), angleParam("leftAngle", 75, 15, 165), angleParam("rightAngle", 75, 15, 165), lengthParam("height", 2.5), lengthParam("depth", 0.2), angleParam("uvRotation", 0, -180, 180)}},
	"cylinderWall":  {Kind: "primitive", AllowOpenings: true, Params: []paramSpec{lengthParamRange("radius", 2.5, 0.05, 100), lengthParamRange("height", 2.5, 0.1, 50), lengthParamRange("thickness", 0.2, 0.02, 2), angleParam("arcAngle", 360, 15, 360), countParam("archSegments", 16, 4, 64)}},
	"dome":          {Kind: "primitive", Params: []paramSpec{lengthParamRange("radius", 2.5, 0.05, 100), lengthParamRange("height", 1.5, 0.05, 50), lengthParamRange("thickness", 0.12, 0.02, 2), lengthParamRange("topRadius", 0, 0, 100), angleParam("arcAngle", 360, 15, 360), countParam("radialSegments", 64, 3, 128)}},

	"hyperbolicParaboloid": {Kind: "procedural", Params: []paramSpec{lengthParam("width", 1), lengthParam("depth", 1), lengthParam("height", 0.5), countParam("uSegments", 24, 4, 128), countParam("vSegments", 24, 2, 128)}},
	"hyperboloidOneSheet":  {Kind: "procedural", Params: []paramSpec{lengthParam("radius", 0.5), lengthParam("height", 1), countParam("radialSegments", 32, 3, 128), countParam("heightSegments", 16, 2, 128)}},
	"hyperboloidTwoSheet":  {Kind: "procedural", Params: []paramSpec{lengthParam("radius", 0.35), lengthParam("height", 1.2), countParam("radialSegments", 32, 3, 128), countParam("heightSegments", 12, 2, 128)}},
	"helicoid":             {Kind: "procedural", Params: []paramSpec{lengthParam("radius", 0.6), lengthParam("height", 1), scalarParam("turns", 1.5, 0.25, 8), countParam("radialSegments", 32, 3, 128), countParam("heightSegments", 24, 2, 128)}},
	"surfaceOfRevolution":  {Kind: "procedural", AllowProfile: true, Params: []paramSpec{lengthParam("radius", 0.5), lengthParam("height", 1), countParam("radialSegments", 32, 3, 128), countParam("heightSegments", 16, 2, 128)}},
	"threadedFastener": {
		Kind:          "procedural",
		FastenerEnums: true,
		Params: []paramSpec{
			lengthParam("diameter", 8), lengthParam("pitch", 1.25),
			{Key: "length", Kind: "length", Min: 0, Max: 10000, Default: 30},
			{Key: "threadLength", Kind: "length", Min: 0, Max: 10000, Default: 22},
			countParam("radialSegments", 24, 6, 64), countParam("segmentsPerTurn", 8, 2, 24),
			{Key: "acrossFlats", Kind: "length", Min: 0.0001, Max: 10000},
			{Key: "nutHeight", Kind: "length", Min: 0.0001, Max: 10000},
			{Key: "washerInner", Kind: "length", Min: 0.0001, Max: 10000},
			{Key: "washerOuter", Kind: "length", Min: 0.0001, Max: 10000},
			{Key: "washerThickness", Kind: "length", Min: 0.0001, Max: 10000},
		},
	},
	"involuteGear": {Kind: "procedural", Params: []paramSpec{
		lengthParamRange("module", 2, 0.0001, 5), countParam("teeth", 20, 8, 80),
		scalarParam("pressureAngle", 20, 10, 25), lengthParamRange("faceWidth", 10, 0.0001, 30),
		{Key: "bore", Kind: "length", Min: 0, Max: 500}, {Key: "keywayWidth", Kind: "length", Min: 0, Max: 100},
		{Key: "keywayDepth", Kind: "length", Min: 0, Max: 100}, scalarParam("helixAngle", 0, -45, 45),
		countParam("samplesPerFlank", 8, 8, 32),
	}},
	"rack": {Kind: "procedural", Params: []paramSpec{
		lengthParamRange("module", 2, 0.0001, 5), countParam("teeth", 20, 4, 80),
		scalarParam("pressureAngle", 20, 10, 25), lengthParamRange("faceWidth", 10, 0.0001, 30),
		lengthParamRange("height", 10, 0.0001, 100), countParam("samplesPerFlank", 8, 8, 32),
	}},
	"sprocket": {Kind: "procedural", Params: []paramSpec{
		lengthParamRange("pitch", 12.7, 0.0001, 50), countParam("teeth", 18, 9, 80),
		lengthParamRange("rollerDiameter", 7.75, 0.0001, 30), lengthParamRange("thickness", 6, 0.0001, 20),
		{Key: "bore", Kind: "length", Min: 0, Max: 200},
	}},
	"shaft": {Kind: "procedural", Params: []paramSpec{
		lengthParamRange("diameter", 20, 0.0001, 500), lengthParamRange("length", 100, 0.0001, 5000),
		{Key: "chamfer", Kind: "length", Min: 0, Max: 100}, countParam("radialSegments", 32, 8, 64),
	}},
	"extrusionProfile": {Kind: "procedural", AllowSeries: true, Params: []paramSpec{
		lengthParamRange("size", 20, 0.0001, 500), lengthParamRange("length", 500, 0.0001, 1500),
		countParam("capStart", 1, 0, 1), countParam("capEnd", 1, 0, 1),
	}},
	"bearing": {Kind: "procedural", Params: []paramSpec{
		lengthParamRange("bore", 8, 0.0001, 200), lengthParamRange("outerDiameter", 22, 0.0001, 500),
		lengthParamRange("width", 7, 0.0001, 100), countParam("ballCount", 8, 6, 30),
		lengthParamRange("ballDiameter", 3.5, 0.0001, 60),
	}},
	"wall": {Kind: "procedural", AllowOpenings: true, Params: []paramSpec{
		lengthParamRange("width", 4, 0.1, 100), lengthParamRange("height", 3, 0.1, 50),
		lengthParamRange("thickness", 0.2, 0.02, 2), countParam("archSegments", 16, 4, 64),
	}},
}

var revolutionProfiles = map[string]bool{"vase": true, "lampshade": true, "bowl": true}
var extrusionSeries = map[string]bool{"2020": true, "3030": true, "4040": true}
var fastenerPartTypes = map[string]bool{"bolt": true, "screw": true, "setScrew": true, "stud": true, "nut": true, "washer": true}
var fastenerHeadTypes = map[string]bool{"hex": true, "socket": true, "pan": true, "countersunk": true, "set": true}
var fastenerThreadGrades = map[string]bool{"L0": true, "L1": true}

var nodeIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]+$`)

// Geometry 是校验并补全默认值后的几何，同时供指标计算使用。
type Geometry struct {
	Raw         map[string]any
	Kind        string
	Shape       string
	Params      map[string]float64
	Openings    []map[string]any
	Series      string
	Profile     string
	PartType    string
	HeadType    string
	ThreadGrade string
	Nodes       []*Node
}

// Node 是组合素材节点。
type Node struct {
	ID        string
	ParentID  *string
	Type      string
	Transform Transform
	Geometry  *Geometry
	Material  json.RawMessage
}

type Transform struct {
	Position [3]float64
	Rotation [4]float64
	Scale    [3]float64
}

func identityTransform() Transform {
	return Transform{
		Position: [3]float64{0, 0, 0},
		Rotation: [4]float64{0, 0, 0, 1},
		Scale:    [3]float64{1, 1, 1},
	}
}

// ParseGeometry 校验资产几何并返回补全默认值后的结构；错误格式与 Node 一致。
func ParseGeometry(raw any) (*Geometry, *BodyError) {
	object, ok := raw.(map[string]any)
	if !ok {
		return nil, pathError("geometry", "Invalid input: expected object, received "+typeName(raw))
	}
	kind := "primitive"
	if value, exists := object["kind"]; exists {
		text, ok := value.(string)
		if !ok {
			return nil, pathError("geometry.kind", "Invalid input: expected string, received "+typeName(value))
		}
		kind = text
	}
	switch kind {
	case "primitive", "procedural":
		return parseShapeGeometry(object, kind)
	case "composite":
		return parseCompositeGeometry(object)
	default:
		return nil, pathError("geometry.kind", `Invalid option: expected one of "primitive"|"procedural"|"composite"`)
	}
}

func parseShapeGeometry(object map[string]any, kind string) (*Geometry, *BodyError) {
	shapeValue, exists := object["shape"]
	if !exists {
		return nil, pathError("geometry.shape", "Invalid input: expected string, received undefined")
	}
	shape, ok := shapeValue.(string)
	if !ok {
		return nil, pathError("geometry.shape", "Invalid input: expected string, received "+typeName(shapeValue))
	}
	spec, exists := shapeSpecs[shape]
	if !exists || spec.Kind != kind {
		return nil, pathError("geometry.shape", "Invalid input: expected "+kind+" shape")
	}

	allowed := map[string]bool{"kind": true, "shape": true, "params": true}
	if spec.AllowOpenings {
		allowed["openings"] = true
	}
	if spec.AllowSeries {
		allowed["series"] = true
	}
	if spec.AllowProfile {
		allowed["profile"] = true
	}
	if spec.FastenerEnums {
		allowed["partType"] = true
		allowed["headType"] = true
		allowed["threadGrade"] = true
	}
	if unknown := unknownKey(object, allowed); unknown != "" {
		return nil, pathError("geometry", unrecognizedMessage([]string{unknown}))
	}

	paramsValue := object["params"]
	params, bodyErr := parseShapeParams(shape, spec, paramsValue)
	if bodyErr != nil {
		return nil, bodyErr
	}

	geometry := &Geometry{Raw: map[string]any{}, Kind: kind, Shape: shape, Params: params}
	geometry.Raw["kind"] = kind
	geometry.Raw["shape"] = shape
	normalizedParams := make(map[string]any, len(params))
	for key, value := range params {
		normalizedParams[key] = value
	}
	geometry.Raw["params"] = normalizedParams

	if spec.AllowSeries {
		series := "2020"
		if value, exists := object["series"]; exists {
			text, ok := value.(string)
			if !ok || !extrusionSeries[text] {
				return nil, pathError("geometry.series", `Invalid option: expected one of "2020"|"3030"|"4040"`)
			}
			series = text
		}
		geometry.Series = series
		geometry.Raw["series"] = series
	}
	if spec.AllowProfile {
		profile := "vase"
		if value, exists := object["profile"]; exists {
			text, ok := value.(string)
			if !ok || !revolutionProfiles[text] {
				return nil, pathError("geometry.profile", `Invalid option: expected one of "vase"|"lampshade"|"bowl"`)
			}
			profile = text
		}
		geometry.Profile = profile
		geometry.Raw["profile"] = profile
	}
	if spec.FastenerEnums {
		partType, headType, grade := "bolt", "hex", "L1"
		if value, exists := object["partType"]; exists {
			text, ok := value.(string)
			if !ok || !fastenerPartTypes[text] {
				return nil, pathError("geometry.partType", "Invalid option")
			}
			partType = text
		}
		if value, exists := object["headType"]; exists {
			text, ok := value.(string)
			if !ok || !fastenerHeadTypes[text] {
				return nil, pathError("geometry.headType", "Invalid option")
			}
			headType = text
		}
		if value, exists := object["threadGrade"]; exists {
			text, ok := value.(string)
			if !ok || !fastenerThreadGrades[text] {
				return nil, pathError("geometry.threadGrade", `Invalid option: expected one of "L0"|"L1"`)
			}
			grade = text
		}
		geometry.PartType = partType
		geometry.HeadType = headType
		geometry.ThreadGrade = grade
		geometry.Raw["partType"] = partType
		geometry.Raw["headType"] = headType
		geometry.Raw["threadGrade"] = grade
	}
	if spec.AllowOpenings {
		openings := make([]map[string]any, 0)
		normalized := make([]any, 0)
		if value, exists := object["openings"]; exists {
			array, ok := value.([]any)
			if !ok {
				return nil, pathError("geometry.openings", "Invalid input: expected array, received "+typeName(value))
			}
			if len(array) > wallOpeningMax {
				return nil, pathError("geometry.openings", fmt.Sprintf("Too big: expected array to have <=%d items", wallOpeningMax))
			}
			for index, item := range array {
				opening, err := parseWallOpening(item, index)
				if err != nil {
					return nil, err
				}
				openings = append(openings, opening)
				normalized = append(normalized, opening)
			}
		}
		geometry.Openings = openings
		geometry.Raw["openings"] = normalized
	}
	return geometry, nil
}

func parseShapeParams(shape string, spec shapeSpec, raw any) (map[string]float64, *BodyError) {
	object := map[string]any{}
	if raw != nil {
		value, ok := raw.(map[string]any)
		if !ok {
			return nil, pathError("geometry.params", "Invalid input: expected object, received "+typeName(raw))
		}
		object = value
	}
	specs := make(map[string]paramSpec, len(spec.Params))
	for _, param := range spec.Params {
		specs[param.Key] = param
	}
	unknown := make([]string, 0)
	for key := range object {
		if _, ok := specs[key]; !ok {
			unknown = append(unknown, key)
		}
	}
	if len(unknown) > 0 {
		return nil, pathError("geometry.params", unrecognizedMessage(unknown))
	}

	params := make(map[string]float64, len(spec.Params))
	for _, param := range spec.Params {
		value, exists := object[param.Key]
		if !exists {
			if param.Required {
				params[param.Key] = param.Default
			}
			continue
		}
		number, ok := value.(json.Number)
		if !ok {
			return nil, pathError("geometry.params."+param.Key, "Invalid input: expected number, received "+typeName(value))
		}
		parsed, err := number.Float64()
		if err != nil || math.IsNaN(parsed) {
			return nil, pathError("geometry.params."+param.Key, "Invalid input: expected number, received NaN")
		}
		if math.IsInf(parsed, 0) {
			return nil, pathError("geometry.params."+param.Key, "Invalid input: expected number, received Infinity")
		}
		if param.Integer && math.Trunc(parsed) != parsed {
			return nil, pathError("geometry.params."+param.Key, "Invalid input: expected int, received number")
		}
		if parsed < param.Min {
			return nil, pathError("geometry.params."+param.Key, "Too small: expected number to be >="+formatNumber(param.Min))
		}
		if parsed > param.Max {
			return nil, pathError("geometry.params."+param.Key, "Too big: expected number to be <="+formatNumber(param.Max))
		}
		params[param.Key] = parsed
	}
	return params, nil
}

func parseWallOpening(raw any, index int) (map[string]any, *BodyError) {
	prefix := fmt.Sprintf("geometry.openings.%d", index)
	object, ok := raw.(map[string]any)
	if !ok {
		return nil, pathError(prefix, "Invalid input: expected object, received "+typeName(raw))
	}
	if unknown := unknownKey(object, map[string]bool{"id": true, "kind": true, "shape": true, "x": true, "y": true, "width": true, "height": true}); unknown != "" {
		return nil, pathError(prefix, unrecognizedMessage([]string{unknown}))
	}
	id, _ := object["id"].(string)
	id = strings.TrimSpace(id)
	if id == "" || utf8.RuneCountInString(id) > 40 {
		return nil, pathError(prefix+".id", "String must contain at most 40 character(s)")
	}
	kind := "window"
	if value, exists := object["kind"]; exists {
		text, ok := value.(string)
		if !ok || (text != "window" && text != "door") {
			return nil, pathError(prefix+".kind", `Invalid option: expected one of "window"|"door"`)
		}
		kind = text
	}
	shape := "rect"
	if value, exists := object["shape"]; exists {
		text, ok := value.(string)
		if !ok || (text != "rect" && text != "arch" && text != "circle") {
			return nil, pathError(prefix+".shape", `Invalid option: expected one of "rect"|"arch"|"circle"`)
		}
		shape = text
	}
	numbers := map[string]float64{}
	for _, key := range []string{"x", "y", "width", "height"} {
		value, exists := object[key]
		if !exists {
			return nil, pathError(prefix+"."+key, "Invalid input: expected number, received undefined")
		}
		number, ok := value.(json.Number)
		if !ok {
			return nil, pathError(prefix+"."+key, "Invalid input: expected number, received "+typeName(value))
		}
		parsed, err := number.Float64()
		if err != nil || math.IsNaN(parsed) || math.IsInf(parsed, 0) {
			return nil, pathError(prefix+"."+key, "Invalid input: expected number, received NaN")
		}
		numbers[key] = parsed
	}
	if numbers["y"] < 0 {
		return nil, pathError(prefix+".y", "Too small: expected number to be >=0")
	}
	for _, key := range []string{"width", "height"} {
		if numbers[key] < 0.1 {
			return nil, pathError(prefix+"."+key, "Too small: expected number to be >=0.1")
		}
		if numbers[key] > 1000 {
			return nil, pathError(prefix+"."+key, "Too big: expected number to be <=1000")
		}
	}
	opening := map[string]any{"id": id, "kind": kind, "shape": shape}
	for key, value := range numbers {
		opening[key] = value
	}
	return opening, nil
}

func parseCompositeGeometry(object map[string]any) (*Geometry, *BodyError) {
	if unknown := unknownKey(object, map[string]bool{"kind": true, "nodes": true}); unknown != "" {
		return nil, pathError("geometry", unrecognizedMessage([]string{unknown}))
	}
	value, exists := object["nodes"]
	if !exists {
		return nil, pathError("geometry.nodes", "Invalid input: expected array, received undefined")
	}
	array, ok := value.([]any)
	if !ok {
		return nil, pathError("geometry.nodes", "Invalid input: expected array, received "+typeName(value))
	}
	if len(array) == 0 {
		return nil, pathError("geometry.nodes", "组合素材至少包含 1 个节点")
	}
	if len(array) > 200 {
		return nil, pathError("geometry.nodes", "Too big: expected array to have <=200 items")
	}

	nodes := make([]*Node, 0, len(array))
	normalized := make([]any, 0, len(array))
	ids := make(map[string]bool, len(array))
	for index, item := range array {
		node, rawNode, err := parseCompositeNode(item, index)
		if err != nil {
			return nil, err
		}
		if ids[node.ID] {
			return nil, pathError(fmt.Sprintf("geometry.nodes.%d.id", index), "节点 ID 重复")
		}
		ids[node.ID] = true
		nodes = append(nodes, node)
		normalized = append(normalized, rawNode)
	}

	parentOf := make(map[string]*string, len(nodes))
	for _, node := range nodes {
		parentOf[node.ID] = node.ParentID
	}
	hasRoot := false
	for index, node := range nodes {
		if node.ParentID == nil {
			hasRoot = true
			continue
		}
		if !ids[*node.ParentID] {
			return nil, pathError(fmt.Sprintf("geometry.nodes.%d.parentId", index), "父节点不存在")
		}
		if *node.ParentID == node.ID {
			return nil, pathError(fmt.Sprintf("geometry.nodes.%d.parentId", index), "节点不能以自身为父节点")
		}
		visited := map[string]bool{node.ID: true}
		cursor := node.ParentID
		for cursor != nil && *cursor != "" {
			if visited[*cursor] {
				return nil, pathError(fmt.Sprintf("geometry.nodes.%d.parentId", index), "父子关系不能形成环")
			}
			visited[*cursor] = true
			cursor = parentOf[*cursor]
		}
	}
	if !hasRoot {
		return nil, pathError("geometry.nodes", "组合素材至少需要 1 个根节点")
	}
	for index, node := range nodes {
		if node.Type == "mesh" && node.Geometry == nil {
			return nil, pathError(fmt.Sprintf("geometry.nodes.%d.geometry", index), "mesh 节点必须提供 geometry")
		}
		if node.Type == "group" && node.Geometry != nil {
			return nil, pathError(fmt.Sprintf("geometry.nodes.%d.geometry", index), "group 节点不能提供 geometry")
		}
		if node.Type == "group" && len(node.Material) > 0 {
			return nil, pathError(fmt.Sprintf("geometry.nodes.%d.material", index), "group 节点不能提供 material")
		}
	}

	return &Geometry{Raw: map[string]any{"kind": "composite", "nodes": normalized}, Kind: "composite", Nodes: nodes}, nil
}

func parseCompositeNode(raw any, index int) (*Node, map[string]any, *BodyError) {
	prefix := fmt.Sprintf("geometry.nodes.%d", index)
	object, ok := raw.(map[string]any)
	if !ok {
		return nil, nil, pathError(prefix, "Invalid input: expected object, received "+typeName(raw))
	}
	if unknown := unknownKey(object, map[string]bool{"id": true, "name": true, "parentId": true, "type": true, "transform": true, "geometry": true, "material": true, "visible": true, "castShadow": true, "receiveShadow": true}); unknown != "" {
		return nil, nil, pathError(prefix, unrecognizedMessage([]string{unknown}))
	}
	id, _ := object["id"].(string)
	id = strings.TrimSpace(id)
	if id == "" || utf8.RuneCountInString(id) > 40 || !nodeIDPattern.MatchString(id) {
		return nil, nil, pathError(prefix+".id", "节点 ID 只能包含字母、数字、下划线与连字符")
	}
	name, exists := object["name"]
	nameText, ok := name.(string)
	nameText = strings.TrimSpace(nameText)
	if !exists || !ok || nameText == "" {
		return nil, nil, pathError(prefix+".name", "节点名称不能为空")
	}
	if utf8.RuneCountInString(nameText) > 120 {
		return nil, nil, pathError(prefix+".name", "Too big: expected string to have <=120 characters")
	}
	nodeType, _ := object["type"].(string)
	if nodeType != "group" && nodeType != "mesh" {
		return nil, nil, pathError(prefix+".type", `Invalid option: expected one of "group"|"mesh"`)
	}

	var parentID *string
	if value, exists := object["parentId"]; exists && value != nil {
		text, ok := value.(string)
		if !ok {
			return nil, nil, pathError(prefix+".parentId", "Invalid input: expected string, received "+typeName(value))
		}
		text = strings.TrimSpace(text)
		if utf8.RuneCountInString(text) > 40 {
			return nil, nil, pathError(prefix+".parentId", "Too big: expected string to have <=40 characters")
		}
		parentID = &text
	}

	transform := identityTransform()
	rawTransform := map[string]any{
		"position": []any{0.0, 0.0, 0.0},
		"rotation": []any{0.0, 0.0, 0.0, 1.0},
		"scale":    []any{1.0, 1.0, 1.0},
	}
	if value, exists := object["transform"]; exists {
		objectValue, ok := value.(map[string]any)
		if !ok {
			return nil, nil, pathError(prefix+".transform", "Invalid input: expected object, received "+typeName(value))
		}
		if unknown := unknownKey(objectValue, map[string]bool{"position": true, "rotation": true, "scale": true}); unknown != "" {
			return nil, nil, pathError(prefix+".transform", unrecognizedMessage([]string{unknown}))
		}
		if value, exists := objectValue["position"]; exists {
			vector, err := parseNumberTuple(value, 3, prefix+".transform.position")
			if err != nil {
				return nil, nil, err
			}
			transform.Position = [3]float64{vector[0], vector[1], vector[2]}
			rawTransform["position"] = []any{vector[0], vector[1], vector[2]}
		}
		if value, exists := objectValue["rotation"]; exists {
			vector, err := parseNumberTuple(value, 4, prefix+".transform.rotation")
			if err != nil {
				return nil, nil, err
			}
			length := math.Hypot(math.Hypot(vector[0], vector[1]), math.Hypot(vector[2], vector[3]))
			if math.Abs(length-1) >= 0.01 {
				return nil, nil, pathError(prefix+".transform.rotation", "四元数长度必须为 1")
			}
			transform.Rotation = [4]float64{vector[0], vector[1], vector[2], vector[3]}
			rawTransform["rotation"] = []any{vector[0], vector[1], vector[2], vector[3]}
		}
		if value, exists := objectValue["scale"]; exists {
			vector, err := parseNumberTuple(value, 3, prefix+".transform.scale")
			if err != nil {
				return nil, nil, err
			}
			transform.Scale = [3]float64{vector[0], vector[1], vector[2]}
			rawTransform["scale"] = []any{vector[0], vector[1], vector[2]}
		}
	}

	var geometry *Geometry
	var rawGeometry any
	if value, exists := object["geometry"]; exists && value != nil {
		parsed, err := parseNodeGeometry(value, prefix+".geometry")
		if err != nil {
			return nil, nil, err
		}
		geometry = parsed
		rawGeometry = parsed.Raw
	}
	var material json.RawMessage
	var rawMaterial any
	if value, exists := object["material"]; exists && value != nil {
		normalized, err := normalizeMaterialParamsValue(value, prefix+".material", true)
		if err != nil {
			return nil, nil, err
		}
		material = normalized
		rawMaterial = decodeRawValue(normalized)
	}

	visible := true
	if value, exists := object["visible"]; exists {
		flag, ok := value.(bool)
		if !ok {
			return nil, nil, pathError(prefix+".visible", "Invalid input: expected boolean, received "+typeName(value))
		}
		visible = flag
	}
	castShadow := true
	if value, exists := object["castShadow"]; exists {
		flag, ok := value.(bool)
		if !ok {
			return nil, nil, pathError(prefix+".castShadow", "Invalid input: expected boolean, received "+typeName(value))
		}
		castShadow = flag
	}
	receiveShadow := true
	if value, exists := object["receiveShadow"]; exists {
		flag, ok := value.(bool)
		if !ok {
			return nil, nil, pathError(prefix+".receiveShadow", "Invalid input: expected boolean, received "+typeName(value))
		}
		receiveShadow = flag
	}

	node := &Node{ID: id, ParentID: parentID, Type: nodeType, Transform: transform, Geometry: geometry, Material: material}
	rawNode := map[string]any{
		"id": id, "name": nameText, "type": nodeType,
		"transform": rawTransform, "visible": visible,
		"castShadow": castShadow, "receiveShadow": receiveShadow,
	}
	if parentID != nil {
		rawNode["parentId"] = *parentID
	} else {
		rawNode["parentId"] = nil
	}
	if rawGeometry != nil {
		rawNode["geometry"] = rawGeometry
	}
	if rawMaterial != nil {
		rawNode["material"] = rawMaterial
	}
	return node, rawNode, nil
}

func parseNodeGeometry(raw any, prefix string) (*Geometry, *BodyError) {
	object, ok := raw.(map[string]any)
	if !ok {
		return nil, pathError(prefix, "Invalid input: expected object, received "+typeName(raw))
	}
	kind, _ := object["kind"].(string)
	if kind == "model" {
		if unknown := unknownKey(object, map[string]bool{"kind": true, "modelId": true, "meshKey": true}); unknown != "" {
			return nil, pathError(prefix, unrecognizedMessage([]string{unknown}))
		}
		modelID, _ := object["modelId"].(string)
		meshKey, _ := object["meshKey"].(string)
		if !uuidPattern.MatchString(modelID) {
			return nil, pathError(prefix+".modelId", "Invalid UUID")
		}
		meshKey = strings.TrimSpace(meshKey)
		if meshKey == "" || utf8.RuneCountInString(meshKey) > 120 {
			return nil, pathError(prefix+".meshKey", "String must contain at most 120 character(s)")
		}
		return &Geometry{Raw: map[string]any{"kind": "model", "modelId": modelID, "meshKey": meshKey}, Kind: "model"}, nil
	}
	parsed, err := ParseGeometry(object)
	if err != nil {
		if err.Fields != nil {
			fields := make(map[string]string, len(err.Fields))
			for key, value := range err.Fields {
				fields[prefix+"."+strings.TrimPrefix(key, "geometry.")] = value
			}
			return nil, &BodyError{Message: strings.Replace(err.Message, "geometry", prefix, 1), Fields: fields}
		}
		return nil, err
	}
	if parsed.Kind == "composite" {
		return nil, pathError(prefix+".kind", "Invalid option: expected one of \"primitive\"|\"procedural\"|\"model\"")
	}
	return parsed, nil
}

func parseNumberTuple(raw any, size int, path string) ([]float64, *BodyError) {
	array, ok := raw.([]any)
	if !ok {
		return nil, pathError(path, "Invalid input: expected array, received "+typeName(raw))
	}
	if len(array) != size {
		return nil, pathError(path, fmt.Sprintf("Too %s: expected array to have %d items", "big", size))
	}
	values := make([]float64, size)
	for index, item := range array {
		number, ok := item.(json.Number)
		if !ok {
			return nil, pathError(fmt.Sprintf("%s.%d", path, index), "Invalid input: expected number, received "+typeName(item))
		}
		parsed, err := number.Float64()
		if err != nil || math.IsNaN(parsed) || math.IsInf(parsed, 0) {
			return nil, pathError(fmt.Sprintf("%s.%d", path, index), "Invalid input: expected number, received NaN")
		}
		values[index] = parsed
	}
	return values, nil
}

func unknownKey(object map[string]any, allowed map[string]bool) string {
	keys := make([]string, 0)
	for key := range object {
		if !allowed[key] {
			keys = append(keys, key)
		}
	}
	if len(keys) == 0 {
		return ""
	}
	sort.Strings(keys)
	return keys[0]
}

func unrecognizedMessage(keys []string) string {
	sort.Strings(keys)
	quoted := make([]string, len(keys))
	for index, key := range keys {
		quoted[index] = strconv.Quote(key)
	}
	if len(quoted) == 1 {
		return "Unrecognized key: " + quoted[0]
	}
	return "Unrecognized keys: " + strings.Join(quoted, ", ")
}

func typeName(value any) string {
	switch value.(type) {
	case nil:
		return "null"
	case string:
		return "string"
	case bool:
		return "boolean"
	case json.Number:
		return "number"
	case []any:
		return "array"
	default:
		return "object"
	}
}

func formatNumber(value float64) string {
	return strconv.FormatFloat(value, 'f', -1, 64)
}

func decodeRawValue(raw json.RawMessage) any {
	var value any
	decoder := json.NewDecoder(strings.NewReader(string(raw)))
	decoder.UseNumber()
	if err := decoder.Decode(&value); err != nil {
		return nil
	}
	return value
}
