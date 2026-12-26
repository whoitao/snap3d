package scene

import (
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"sort"
	"strings"
	"unicode/utf16"
)

var (
	nodeIDPattern       = regexp.MustCompile(`^n_[A-Za-z0-9_-]{8,24}$`)
	cameraIDPattern     = regexp.MustCompile(`^cam_[A-Za-z0-9_-]{8,24}$`)
	materialIDPattern   = regexp.MustCompile(`^mat_[A-Za-z0-9_-]{8,24}$`)
	collectionIDPattern = regexp.MustCompile(`^col_[A-Za-z0-9_-]{8,24}$`)
	hexColorPattern     = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
	uuidPattern         = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$`)
)

// ValidateForType 按目标写入版本迁移并校验场景，且校验场景项目类型。
func ValidateForType(raw json.RawMessage, projectType ProjectType, target int) ValidationResult {
	config := readProjectConfig(projectType)
	scene, issues := migrateAndValidate(raw, target, resolveValidationLimits(config))
	if len(issues) > 0 {
		return ValidationResult{Failure: validationFailure(issues)}
	}
	if scene["projectType"] != projectType.Code {
		return ValidationResult{Failure: &Failure{
			Status: 400, Code: CodeValidationFailed,
			Message: "场景项目类型与项目不一致",
			Fields:  map[string]string{"scene.projectType": "场景项目类型与项目不一致"},
		}}
	}
	return ValidationResult{OK: true, Scene: encode(scene)}
}

func validationFailure(issues []issue) *Failure {
	fields := map[string]string{}
	for _, item := range issues {
		if len(fields) >= 20 {
			break
		}
		key := "scene"
		if item.path != "" {
			key += "." + item.path
		}
		if _, exists := fields[key]; !exists {
			fields[key] = item.message
		}
	}
	return &Failure{Status: 400, Code: CodeValidationFailed, Message: "场景数据不合法", Fields: fields}
}

func migrateAndValidate(raw json.RawMessage, target int, limits validationLimits) (map[string]any, []issue) {
	original, ok := decodeObject(raw)
	if !ok {
		return nil, []issue{{message: "场景必须是 JSON 对象"}}
	}
	version := 1
	if rawVersion, exists := original["schemaVersion"]; exists {
		parsed, ok := integer(rawVersion)
		if !ok || parsed < 1 {
			return nil, []issue{{message: "场景 schemaVersion 非法：" + displayValue(rawVersion)}}
		}
		version = parsed
	}
	maximum := SchemaVersionV2
	if target >= SchemaVersionV3 {
		maximum = SchemaVersionV3
	}
	if version > maximum {
		return nil, []issue{{path: "schemaVersion", message: "不支持的场景版本 " + itoa(version) + "，当前最高支持 v" + itoa(maximum)}}
	}

	scene := cloneObject(original)
	if target >= SchemaVersionV3 {
		if version != SchemaVersionV3 {
			migrateToV3(scene)
		}
		applyV3Defaults(scene)
	} else {
		if version != SchemaVersionV2 {
			scene["schemaVersion"] = SchemaVersionV2
			scene["rendering"] = mergeDefaultsObject(scene["rendering"], defaultRenderingV2())
		}
		applyMaterialDefaults(scene)
		if _, exists := scene["rendering"]; !exists {
			scene["rendering"] = defaultRenderingV2()
		}
	}

	validator := &sceneValidator{}
	validator.validateScene(scene, target >= SchemaVersionV3, limits)
	return scene, validator.issues
}

func migrateToV3(scene map[string]any) {
	scene["schemaVersion"] = SchemaVersionV3
	scene["rendering"] = mergeDefaultsObject(scene["rendering"], defaultRenderingV3())
	if environment, ok := object(scene["environment"]); ok {
		if _, exists := environment["environmentIntensity"]; !exists {
			environment["environmentIntensity"] = 1
		}
	}
	if materials, ok := object(scene["materials"]); ok {
		for _, value := range materials {
			if material, ok := object(value); ok {
				if _, exists := material["envMapIntensity"]; !exists {
					material["envMapIntensity"] = 1
				}
			}
		}
	}
	if nodes, ok := array(scene["nodes"]); ok {
		for _, value := range nodes {
			node, ok := object(value)
			if !ok || node["type"] != "light" {
				continue
			}
			if light, ok := object(node["light"]); ok && light["kind"] == "hemisphere" {
				if _, exists := light["groundColor"]; !exists {
					light["groundColor"] = "#2b333d"
				}
			}
		}
	}
	if editor, ok := object(scene["editor"]); ok {
		if _, ok := array(editor["bookmarks"]); !ok {
			editor["bookmarks"] = []any{}
		}
	} else {
		scene["editor"] = map[string]any{"bookmarks": []any{}}
	}
}

func applyV3Defaults(scene map[string]any) {
	if _, exists := scene["rendering"]; !exists {
		scene["rendering"] = defaultRenderingV3()
	} else if rendering, ok := object(scene["rendering"]); ok {
		if shadows, ok := object(rendering["shadows"]); ok {
			fillMissing(shadows, map[string]any{"type": "pcfsoft", "radius": 1})
		}
		if _, exists := rendering["walk"]; !exists {
			rendering["walk"] = map[string]any{"mode": "auto", "start": nil}
		}
		if _, exists := rendering["postProcessing"]; !exists {
			rendering["postProcessing"] = defaultPostProcessing()
		} else if post, ok := object(rendering["postProcessing"]); ok {
			fillMissing(post, defaultPostProcessing())
			applyPostEffectDefaults(post)
		}
	}
	if environment, ok := object(scene["environment"]); ok {
		fillMissing(environment, map[string]any{"environmentIntensity": 1})
	}
	applyMaterialDefaults(scene)
	if editor, ok := object(scene["editor"]); ok {
		fillMissing(editor, map[string]any{"bookmarks": []any{}})
	}
}

func applyMaterialDefaults(scene map[string]any) {
	materials, ok := object(scene["materials"])
	if !ok {
		return
	}
	for _, value := range materials {
		material, ok := object(value)
		if !ok {
			continue
		}
		defaults := defaultMaterial()
		delete(defaults, "name")
		fillMissing(material, defaults)
		if version, ok := integer(scene["schemaVersion"]); ok && version == SchemaVersionV3 {
			fillMissing(material, map[string]any{"envMapIntensity": 1})
		}
	}
}

func defaultRenderingV3() map[string]any {
	return map[string]any{
		"version":        1,
		"shadows":        map[string]any{"enabled": true, "mapSize": 1024, "type": "pcfsoft", "radius": 1},
		"ground":         map[string]any{"enabled": true, "color": "#111a23", "size": 200},
		"walk":           map[string]any{"mode": "auto", "start": nil},
		"postProcessing": defaultPostProcessing(),
	}
}

func defaultPostProcessing() map[string]any {
	return map[string]any{"version": 1, "enabled": false, "quality": "medium", "effects": []any{}}
}

func applyPostEffectDefaults(post map[string]any) {
	effects, ok := array(post["effects"])
	if !ok {
		return
	}
	defaults := map[string]map[string]any{
		"bloom":    {"enabled": false, "intensity": 1, "luminanceThreshold": 0.9, "luminanceSmoothing": 0.1},
		"ssao":     {"enabled": false, "radius": 0.5, "intensity": 1},
		"dof":      {"enabled": false, "focusDistance": 0.1, "focalLength": 0.5, "bokehScale": 1},
		"vignette": {"enabled": false, "offset": 0.3, "darkness": 0.5},
		"smaa":     {"enabled": false},
	}
	for _, value := range effects {
		if effect, ok := object(value); ok {
			if kind, ok := effect["type"].(string); ok && defaults[kind] != nil {
				fillMissing(effect, defaults[kind])
			}
		}
	}
}

func mergeDefaultsObject(value any, defaults map[string]any) map[string]any {
	result := cloneObject(defaults)
	if source, ok := object(value); ok {
		for key, item := range source {
			if key == "shadows" || key == "ground" || key == "postProcessing" {
				if nested, ok := object(item); ok {
					base, _ := object(result[key])
					if base == nil {
						base = map[string]any{}
					}
					fillMissing(nested, base)
					result[key] = nested
					continue
				}
			}
			result[key] = item
		}
	}
	if post, ok := object(result["postProcessing"]); ok {
		fillMissing(post, defaultPostProcessing())
	}
	return result
}

func fillMissing(target map[string]any, defaults map[string]any) {
	for key, value := range defaults {
		if _, exists := target[key]; !exists {
			target[key] = value
		}
	}
}

type sceneValidator struct {
	issues []issue
}

func (v *sceneValidator) add(path, message string) {
	v.issues = append(v.issues, issue{path: path, message: message})
}

func (v *sceneValidator) validateScene(scene map[string]any, v3 bool, limits validationLimits) {
	allowed := []string{"schemaVersion", "meta", "projectType", "units", "environment", "materials", "nodes", "collections", "editor", "rendering"}
	if v3 {
		allowed = append(allowed, "animation")
	}
	v.exactKeys(scene, "", allowed)
	expectedVersion := SchemaVersionV2
	if v3 {
		expectedVersion = SchemaVersionV3
	}
	if version, ok := integer(scene["schemaVersion"]); !ok || version != expectedVersion {
		v.add("schemaVersion", "场景版本与目标版本不一致")
	}
	v.validateMeta(scene["meta"])
	v.validateString(scene, "projectType", "projectType", 1, 40, true)
	if scene["units"] != "m" {
		v.add("units", "场景单位必须为 m")
	}
	v.validateEnvironment(scene["environment"], v3)
	v.validateMaterials(scene["materials"], v3)
	v.validateNodes(scene["nodes"], v3, limits.maxNodes)
	v.validateCollections(scene["collections"])
	v.validateEditor(scene["editor"], v3)
	v.validateRendering(scene["rendering"], v3)
	if v3 {
		v.validateAnimation(scene["animation"])
	}
	if len(v.issues) > 0 {
		return
	}
	if utf16Length(encode(scene)) > limits.maxBytes {
		v.add("", "场景体积超过 2 MB")
		return
	}
	v.validateStructure(scene, limits.maxShadowLights)
}

func (v *sceneValidator) exactKeys(value map[string]any, path string, allowed []string) {
	set := make(map[string]bool, len(allowed))
	for _, key := range allowed {
		set[key] = true
	}
	unknown := make([]string, 0)
	for key := range value {
		if !set[key] {
			unknown = append(unknown, key)
		}
	}
	if len(unknown) > 0 {
		sort.Strings(unknown)
		quoted := make([]string, len(unknown))
		for index, key := range unknown {
			quoted[index] = "'" + key + "'"
		}
		v.add(path, "Unrecognized key(s) in object: "+strings.Join(quoted, ", "))
	}
}

func (v *sceneValidator) validateMeta(value any) {
	meta, ok := object(value)
	if !ok {
		v.add("meta", "Invalid input: expected object, received "+typeName(value))
		return
	}
	v.exactKeys(meta, "meta", []string{"appVersion", "createdAt", "updatedAt"})
	v.validateString(meta, "appVersion", "meta.appVersion", 1, 40, true)
	v.validateString(meta, "createdAt", "meta.createdAt", 1, 0, true)
	v.validateString(meta, "updatedAt", "meta.updatedAt", 1, 0, true)
}

func (v *sceneValidator) validateEnvironment(value any, v3 bool) {
	environment, ok := object(value)
	if !ok {
		v.add("environment", "Invalid input: expected object, received "+typeName(value))
		return
	}
	allowed := []string{"environmentId", "background", "exposure", "toneMapping"}
	if v3 {
		allowed = append(allowed, "environmentIntensity")
	}
	v.exactKeys(environment, "environment", allowed)
	v.validateString(environment, "environmentId", "environment.environmentId", 1, 120, true)
	v.validateNumber(environment, "exposure", "environment.exposure", 0.1, 5, false)
	if v3 {
		v.validateNumber(environment, "environmentIntensity", "environment.environmentIntensity", 0, 4, false)
	}
	if !enum(environment["toneMapping"], "ACESFilmic", "AgX", "Neutral", "Linear", "Reinhard", "Cineon") {
		v.add("environment.toneMapping", "色调映射不合法")
	}
	background, ok := object(environment["background"])
	if !ok {
		v.add("environment.background", "Invalid input: expected object, received "+typeName(environment["background"]))
		return
	}
	v.exactKeys(background, "environment.background", []string{"type", "color", "from", "to"})
	if !enum(background["type"], "color", "gradient") {
		v.add("environment.background.type", "背景类型不合法")
	}
	for _, key := range []string{"color", "from", "to"} {
		v.validateColor(background, key, "environment.background."+key)
	}
}

func (v *sceneValidator) validateMaterials(value any, v3 bool) {
	materials, ok := object(value)
	if !ok {
		v.add("materials", "Invalid input: expected object, received "+typeName(value))
		return
	}
	allowed := []string{"name", "sourceMaterialId", "baseColor", "metalness", "roughness", "opacity", "emissive", "emissiveIntensity", "map", "normalMap", "roughnessMap", "aoMap", "metalnessMap", "emissiveMap", "alphaMap", "mapRepeat", "normalScale", "flatShading", "side", "alphaTest", "textureTransforms", "clearcoat", "clearcoatRoughness", "transmission", "thickness", "ior", "sheen", "sheenRoughness", "sheenColor", "iridescence", "iridescenceIOR", "anisotropy", "anisotropyRotation", "projection", "projectionScale"}
	if v3 {
		allowed = append(allowed, "envMapIntensity")
	}
	for _, id := range sortedKeys(materials) {
		path := "materials." + id
		if !materialIDPattern.MatchString(id) {
			v.add(path, "材质 ID 必须以 mat_ 开头")
		}
		material, ok := object(materials[id])
		if !ok {
			v.add(path, "Invalid input: expected object, received "+typeName(materials[id]))
			continue
		}
		v.exactKeys(material, path, allowed)
		v.validateString(material, "name", path+".name", 1, 80, true)
		if source, exists := material["sourceMaterialId"]; exists && source != nil {
			if text, ok := source.(string); !ok || !uuidPattern.MatchString(text) {
				v.add(path+".sourceMaterialId", "素材 ID 必须是 UUID 或 null")
			}
		}
		v.validateColor(material, "baseColor", path+".baseColor")
		v.validateColor(material, "emissive", path+".emissive")
		for key, bounds := range map[string][2]float64{"metalness": {0, 1}, "roughness": {0, 1}, "opacity": {0, 1}, "emissiveIntensity": {0, 20}, "alphaTest": {0, 1}} {
			v.validateNumber(material, key, path+"."+key, bounds[0], bounds[1], false)
		}
		if v3 {
			v.validateNumber(material, "envMapIntensity", path+".envMapIntensity", 0, 4, false)
		}
		for _, key := range []string{"map", "normalMap", "roughnessMap", "aoMap", "metalnessMap", "emissiveMap", "alphaMap"} {
			if texture := material[key]; texture != nil {
				if text, ok := texture.(string); !ok || text == "" {
					v.add(path+"."+key, "贴图路径必须是非空字符串或 null")
				}
			}
		}
		v.validateNumberArray(material["mapRepeat"], path+".mapRepeat", 2, 0, math.Inf(1), false)
		v.validateNumberArray(material["normalScale"], path+".normalScale", 2, -10, 10, false)
		if _, ok := material["flatShading"].(bool); !ok {
			v.add(path+".flatShading", "Invalid input: expected boolean")
		}
		if !enum(material["side"], "front", "back", "double") {
			v.add(path+".side", "材质面模式不合法")
		}
		if projection, exists := material["projection"]; exists && !enum(projection, "uv", "box", "triplanar") {
			v.add(path+".projection", "UV 投影模式不合法")
		}
		if _, exists := material["projectionScale"]; exists {
			v.validateNumber(material, "projectionScale", path+".projectionScale", math.SmallestNonzeroFloat64, 100, false)
		}
		v.validatePhysicalMaterial(material, path)
	}
}

func (v *sceneValidator) validatePhysicalMaterial(material map[string]any, path string) {
	for _, key := range []string{"clearcoat", "clearcoatRoughness", "transmission", "sheen", "sheenRoughness", "iridescence", "anisotropy"} {
		if _, exists := material[key]; exists {
			v.validateNumber(material, key, path+"."+key, 0, 1, false)
		}
	}
	for key, bounds := range map[string][2]float64{"thickness": {0, 10}, "ior": {1, 2.333}, "iridescenceIOR": {1, 2.333}, "anisotropyRotation": {-180, 180}} {
		if _, exists := material[key]; exists {
			v.validateNumber(material, key, path+"."+key, bounds[0], bounds[1], false)
		}
	}
	if _, exists := material["sheenColor"]; exists {
		v.validateColor(material, "sheenColor", path+".sheenColor")
	}
}

func (v *sceneValidator) validateString(object map[string]any, key, path string, min, max int, trim bool) {
	value, ok := object[key].(string)
	if !ok {
		v.add(path, "Invalid input: expected string, received "+typeName(object[key]))
		return
	}
	length := len([]rune(value))
	if trim {
		length = len([]rune(strings.TrimSpace(value)))
	}
	if length < min || (max > 0 && len([]rune(value)) > max) {
		v.add(path, "字符串长度不合法")
	}
}

func (v *sceneValidator) validateNumber(object map[string]any, key, path string, min, max float64, integerOnly bool) {
	value, exists := object[key]
	if !exists {
		v.add(path, "Invalid input: expected number, received undefined")
		return
	}
	parsed, ok := number(value)
	if !ok || math.IsNaN(parsed) || math.IsInf(parsed, 0) {
		v.add(path, "Invalid input: expected finite number")
		return
	}
	if integerOnly && parsed != math.Trunc(parsed) {
		v.add(path, "Invalid input: expected integer")
		return
	}
	if parsed < min || parsed > max {
		v.add(path, "数值超出允许范围")
	}
}

func (v *sceneValidator) validateNumberArray(value any, path string, length int, min, max float64, integerOnly bool) {
	values, ok := array(value)
	if !ok || len(values) != length {
		v.add(path, "数组长度必须为 "+itoa(length))
		return
	}
	for index, item := range values {
		parsed, ok := number(item)
		if !ok || math.IsNaN(parsed) || math.IsInf(parsed, 0) || parsed < min || parsed > max || (integerOnly && parsed != math.Trunc(parsed)) {
			v.add(path+"."+itoa(index), "数值不合法")
		}
	}
}

func (v *sceneValidator) validateBool(object map[string]any, key, path string) {
	if _, ok := object[key].(bool); !ok {
		v.add(path, "Invalid input: expected boolean, received "+typeName(object[key]))
	}
}

func (v *sceneValidator) validateColor(object map[string]any, key, path string) {
	value, ok := object[key].(string)
	if !ok || !hexColorPattern.MatchString(value) {
		v.add(path, "颜色必须是 #RRGGBB 格式")
	}
}

func (v *sceneValidator) validateID(object map[string]any, key, path string, pattern *regexp.Regexp, message string) {
	value, ok := object[key].(string)
	if !ok || !pattern.MatchString(value) {
		v.add(path, message)
	}
}

func (v *sceneValidator) validateNullableID(object map[string]any, key, path string, pattern *regexp.Regexp, message string) {
	value, exists := object[key]
	if !exists || value == nil {
		if !exists {
			v.add(path, "Invalid input: expected string or null, received undefined")
		}
		return
	}
	text, ok := value.(string)
	if !ok || !pattern.MatchString(text) {
		v.add(path, message)
	}
}

func enum(value any, allowed ...string) bool {
	text, ok := value.(string)
	if !ok {
		return false
	}
	for _, item := range allowed {
		if text == item {
			return true
		}
	}
	return false
}

func enumInt(value int, allowed ...int) bool {
	for _, item := range allowed {
		if value == item {
			return true
		}
	}
	return false
}

func sortedKeys(value map[string]any) []string {
	keys := make([]string, 0, len(value))
	for key := range value {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}

func typeName(value any) string {
	if value == nil {
		return "null"
	}
	switch value.(type) {
	case map[string]any:
		return "object"
	case []any:
		return "array"
	case string:
		return "string"
	case bool:
		return "boolean"
	case json.Number, float64, float32, int, int64:
		return "number"
	default:
		return fmt.Sprintf("%T", value)
	}
}

func displayValue(value any) string {
	if value == nil {
		return "null"
	}
	if text, ok := value.(string); ok {
		return text
	}
	return fmt.Sprint(value)
}

func utf16Length(raw []byte) int {
	return len(utf16.Encode([]rune(string(raw))))
}
