package scene

import (
	"encoding/json"
	"math"
	"sort"
	"strings"
)

const (
	budgetDetailNodeLimit = 20
	violationNodeLimit    = 10
)

var textureKeys = []string{"map", "normalMap", "roughnessMap", "aoMap", "metalnessMap", "emissiveMap", "alphaMap"}

// LimitsForProjectType 从独立项目类型快照解析预算上限。
func LimitsForProjectType(projectType ProjectType) BudgetLimits {
	return readProjectConfig(projectType).Limits
}

// ComputeBudget 计算节点、三角面、阴影灯、UTF-8 字节与材质引用预算。
func ComputeBudget(raw json.RawMessage, limits BudgetLimits, catalogs ...ModelCatalog) BudgetResult {
	scene, ok := decodeObject(raw)
	if !ok {
		scene = map[string]any{}
	}
	nodes, _ := array(scene["nodes"])
	materials, _ := object(scene["materials"])
	if materials == nil {
		materials = map[string]any{}
	}
	effectiveNodes := expandLinkedNodes(nodes)
	var catalog ModelCatalog
	if len(catalogs) > 0 {
		catalog = catalogs[0]
	}
	if catalog.Models == nil {
		catalog.Models = map[string]ModelInfo{}
	}

	result := BudgetResult{
		Breakdown: []BudgetNodeUsage{}, Violations: []BudgetViolation{},
		MissingMaterialNodeIDs: []string{}, MissingTextures: []string{},
	}
	result.Totals.Nodes = len(nodes)
	result.Totals.Bytes = intPointer(len(encode(scene)))
	hiddenNodeIDs := modifierOperandIDs(effectiveNodes)
	unknownNodeIDs := []string{}
	shadowLightIDs := []string{}
	countedModels := map[string]bool{}
	referencedModels := map[string]bool{}
	type baseStat struct {
		shape     string
		triangles int
		source    string
	}
	baseStats := map[string]baseStat{}

	for _, value := range effectiveNodes {
		node, ok := object(value)
		if !ok {
			continue
		}
		id, _ := node["id"].(string)
		if node["type"] == "light" {
			result.Totals.Lights++
			if light, ok := object(node["light"]); ok && light["castShadow"] == true {
				result.Totals.ShadowLights++
				if len(shadowLightIDs) < violationNodeLimit {
					shadowLightIDs = append(shadowLightIDs, id)
				}
			}
			continue
		}
		if node["type"] != "mesh" {
			continue
		}
		result.Totals.Meshes++
		if materialID := node["materialId"]; materialID != nil {
			idText, _ := materialID.(string)
			if _, exists := materials[idText]; !exists {
				result.MissingMaterialNodeIDs = append(result.MissingMaterialNodeIDs, id)
			}
		}
		if hiddenNodeIDs[id] {
			continue
		}
		geometry, ok := object(node["geometry"])
		if !ok {
			continue
		}
		switch geometry["kind"] {
		case "model":
			modelID, _ := geometry["modelId"].(string)
			if modelID != "" {
				referencedModels[modelID] = true
			}
			info, exists := catalog.Models[modelID]
			triangles := 0
			source := "unknown"
			if exists && !countedModels[modelID] {
				countedModels[modelID] = true
				triangles = maxInt(0, info.TriangleCount)
				result.Totals.Models.Triangles += triangles
				source = "exact"
			} else if exists {
				source = "exact"
			}
			baseStats[id] = baseStat{shape: "model", triangles: triangles, source: source}
			continue
		case "custom":
			indices, _ := array(geometry["indices"])
			baseStats[id] = baseStat{shape: "custom", triangles: maxInt(0, len(indices)/3), source: "exact"}
			continue
		case "sweep":
			triangles := estimateSweepTriangles(geometry)
			baseStats[id] = baseStat{shape: "sweep", triangles: triangles, source: "exact"}
			continue
		}
		if _, ok := geometry["shape"].(string); !ok {
			continue
		}
		shape, triangles, source := estimateGeometry(geometry)
		baseStats[id] = baseStat{shape: shape, triangles: triangles, source: source}
	}

	for _, value := range effectiveNodes {
		node, ok := object(value)
		if !ok || node["type"] != "mesh" {
			continue
		}
		id, _ := node["id"].(string)
		if hiddenNodeIDs[id] {
			continue
		}
		base, exists := baseStats[id]
		if !exists {
			continue
		}
		triangles, source := base.triangles, base.source
		if modifiers, ok := array(node["modifiers"]); ok && len(modifiers) > 0 {
			geometry, _ := object(node["geometry"])
			triangles = estimateWithModifiers(triangles, geometry, modifiers)
			if source != "unknown" {
				source = "estimate"
			}
		}
		if source == "unknown" {
			unknownNodeIDs = append(unknownNodeIDs, id)
		}
		result.Totals.Triangles += triangles
		name, _ := node["name"].(string)
		result.Breakdown = append(result.Breakdown, BudgetNodeUsage{ID: id, Name: name, Shape: base.shape, Triangles: triangles, Source: source})
	}

	textures := map[string]bool{}
	for _, value := range materials {
		material, ok := object(value)
		if !ok {
			continue
		}
		for _, key := range textureKeys {
			if path, ok := material[key].(string); ok && path != "" {
				textures[path] = true
			}
		}
	}
	result.Totals.Textures = len(textures)
	result.Totals.Models.Files = len(referencedModels)
	if catalog.Files != nil {
		result.Totals.Models.Files = *catalog.Files
	}
	if catalog.Bytes != nil {
		result.Totals.Models.Bytes = maxInt(0, *catalog.Bytes)
	} else {
		for id := range countedModels {
			result.Totals.Models.Bytes += maxInt(0, catalog.Models[id].Bytes)
		}
	}

	if limits.MaxNodes != nil && len(nodes) > *limits.MaxNodes {
		start := maxInt(0, *limits.MaxNodes)
		end := minInt(len(nodes), start+violationNodeLimit)
		ids := []string{}
		if start <= len(nodes) {
			for _, value := range nodes[start:end] {
				node, _ := object(value)
				id, _ := node["id"].(string)
				ids = append(ids, id)
			}
		}
		result.Violations = append(result.Violations, BudgetViolation{Metric: "nodes", Value: len(nodes), Limit: limits.MaxNodes, NodeIDs: ids, Advice: "reduce_nodes"})
	}
	if limits.MaxTriangles != nil && result.Totals.Triangles > *limits.MaxTriangles {
		result.Violations = append(result.Violations, BudgetViolation{Metric: "triangles", Value: result.Totals.Triangles, Limit: limits.MaxTriangles, NodeIDs: topTriangleNodes(result.Breakdown), Advice: "reduce_triangles"})
	}
	if limits.MaxShadowLights != nil && result.Totals.ShadowLights > *limits.MaxShadowLights {
		result.Violations = append(result.Violations, BudgetViolation{Metric: "shadowLights", Value: result.Totals.ShadowLights, Limit: limits.MaxShadowLights, NodeIDs: shadowLightIDs, Advice: "disable_shadow_lights"})
	}
	if limits.MaxBytes != nil && result.Totals.Bytes != nil && *result.Totals.Bytes > *limits.MaxBytes {
		result.Violations = append(result.Violations, BudgetViolation{Metric: "bytes", Value: *result.Totals.Bytes, Limit: limits.MaxBytes, NodeIDs: []string{}, Advice: "reduce_scene_bytes"})
	}
	if len(unknownNodeIDs) > 0 {
		end := minInt(violationNodeLimit, len(unknownNodeIDs))
		result.Violations = append(result.Violations, BudgetViolation{Metric: "unknownGeometry", Value: len(unknownNodeIDs), Limit: nil, NodeIDs: unknownNodeIDs[:end], Advice: "replace_unknown_geometry"})
	}
	result.OK = len(result.Violations) == 0
	return result
}

// GuardForProjectType 依次执行原始预算、目标版本 Schema/项目类型校验和迁移后预算。
func GuardForProjectType(raw json.RawMessage, projectType ProjectType, locale, operation string, target int, catalogs ...ModelCatalog) GuardResult {
	limits := LimitsForProjectType(projectType)
	rawBudget := ComputeBudget(raw, limits, catalogs...)
	if !rawBudget.OK {
		return GuardResult{Failure: budgetFailure(rawBudget, locale, operation)}
	}
	parsed := ValidateForType(raw, projectType, target)
	if !parsed.OK {
		return GuardResult{Failure: parsed.Failure}
	}
	budget := ComputeBudget(parsed.Scene, limits, catalogs...)
	if !budget.OK {
		return GuardResult{Failure: budgetFailure(budget, locale, operation)}
	}
	return GuardResult{OK: true, Scene: parsed.Scene, Budget: &budget}
}

// HasVisibleMesh 与发布规则一致：mesh 缺省 visible 时视为可见。
func HasVisibleMesh(raw json.RawMessage) bool {
	scene, ok := decodeObject(raw)
	if !ok {
		return false
	}
	nodes, ok := array(scene["nodes"])
	if !ok {
		return false
	}
	for _, value := range nodes {
		node, ok := object(value)
		if ok && node["type"] == "mesh" && node["visible"] != false {
			return true
		}
	}
	return false
}

// NodeCount 返回 nodes 数组长度；非法或缺失 nodes 返回 0。
func NodeCount(raw json.RawMessage) int {
	scene, ok := decodeObject(raw)
	if !ok {
		return 0
	}
	nodes, ok := array(scene["nodes"])
	if !ok {
		return 0
	}
	return len(nodes)
}

func budgetFailure(result BudgetResult, locale, operation string) *Failure {
	zh := locale == "zh-CN"
	descriptions := make([]string, 0, len(result.Violations))
	fields := map[string]string{}
	for _, violation := range result.Violations {
		description := describeBudgetViolation(violation, result, zh)
		descriptions = append(descriptions, description)
		fields["scene.budget."+violation.Metric] = description
	}
	separator := "; "
	ending := ". Publishing is blocked."
	if zh {
		separator = "；"
		ending = "，无法发布"
		if operation == OperationRestore {
			ending = "，无法恢复"
		}
	} else if operation == OperationRestore {
		ending = ". Restore is blocked."
	}
	message := strings.Join(descriptions, separator) + ending
	fields["scene"] = message
	detail := budgetDetail(result)
	for index := range detail.Violations {
		detail.Violations[index].Suggestion = budgetSuggestion(detail.Violations[index].Advice, zh)
	}
	return &Failure{Status: 422, Code: CodeSceneBudgetExceeded, Message: message, Fields: fields, Budget: detail}
}

func describeBudgetViolation(violation BudgetViolation, result BudgetResult, zh bool) string {
	value, limit := itoa(violation.Value), ""
	if violation.Limit != nil {
		limit = itoa(*violation.Limit)
	}
	switch violation.Metric {
	case "nodes":
		if zh {
			return "节点 " + value + " 个，超过上限 " + limit
		}
		return value + " nodes exceed the limit of " + limit
	case "triangles":
		if zh {
			return "三角面 " + value + "，超过上限 " + limit
		}
		return value + " triangles exceed the limit of " + limit
	case "shadowLights":
		if zh {
			return "阴影灯 " + value + " 盏，超过上限 " + limit
		}
		return value + " shadow lights exceed the limit of " + limit
	case "bytes":
		if zh {
			return "场景体积 " + value + " 字节，超过上限 " + limit
		}
		return "Scene size " + value + " bytes exceeds the limit of " + limit
	case "unknownGeometry":
		shapes := []string{}
		seen := map[string]bool{}
		ids := map[string]bool{}
		for _, id := range violation.NodeIDs {
			ids[id] = true
		}
		for _, node := range result.Breakdown {
			if ids[node.ID] && !seen[node.Shape] {
				seen[node.Shape] = true
				shapes = append(shapes, node.Shape)
			}
		}
		if zh {
			suffix := ""
			if len(shapes) > 0 {
				suffix = "（" + strings.Join(shapes, "、") + "）"
			}
			return "包含 " + value + " 个无法估算的几何形状" + suffix
		}
		suffix := ""
		if len(shapes) > 0 {
			suffix = " (" + strings.Join(shapes, ", ") + ")"
		}
		return value + " geometries cannot be estimated" + suffix
	}
	return ""
}

func budgetSuggestion(advice string, zh bool) string {
	switch advice {
	case "reduce_nodes":
		if zh {
			return "请删除或合并不必要的节点后重试"
		}
		return "Remove or merge unnecessary nodes and try again"
	case "reduce_triangles":
		if zh {
			return "请删除或简化高面数对象（见响应中的节点明细）后重试"
		}
		return "Remove or simplify high-poly objects (see node details) and try again"
	case "disable_shadow_lights":
		if zh {
			return "请关闭部分灯光的阴影投射后重试"
		}
		return "Disable shadow casting on some lights and try again"
	case "reduce_scene_bytes":
		if zh {
			return "请减少节点/材质数量，或缩短名称与贴图路径后重试"
		}
		return "Reduce nodes/materials or shorten names and texture paths, then try again"
	case "replace_unknown_geometry":
		if zh {
			return "请升级客户端或移除无法识别的几何对象后重试"
		}
		return "Upgrade the client or remove the unknown geometry, then try again"
	}
	return ""
}

func budgetDetail(result BudgetResult) *BudgetFailureDetail {
	nodes := append([]BudgetNodeUsage(nil), result.Breakdown...)
	sort.Slice(nodes, func(i, j int) bool {
		if nodes[i].Triangles != nodes[j].Triangles {
			return nodes[i].Triangles > nodes[j].Triangles
		}
		return nodes[i].ID < nodes[j].ID
	})
	if len(nodes) > budgetDetailNodeLimit {
		nodes = nodes[:budgetDetailNodeLimit]
	}
	violations := append([]BudgetViolation(nil), result.Violations...)
	return &BudgetFailureDetail{Totals: result.Totals, Violations: violations, Nodes: nonEmptyNodes(nodes), MissingMaterialNodeIDs: nonEmptySlice(result.MissingMaterialNodeIDs), MissingTextures: nonEmptySlice(result.MissingTextures)}
}

func nonEmptyNodes(nodes []BudgetNodeUsage) []BudgetNodeUsage {
	if nodes == nil {
		return []BudgetNodeUsage{}
	}
	return nodes
}

func topTriangleNodes(nodes []BudgetNodeUsage) []string {
	ordered := append([]BudgetNodeUsage(nil), nodes...)
	sort.Slice(ordered, func(i, j int) bool {
		if ordered[i].Triangles != ordered[j].Triangles {
			return ordered[i].Triangles > ordered[j].Triangles
		}
		return ordered[i].ID < ordered[j].ID
	})
	if len(ordered) > violationNodeLimit {
		ordered = ordered[:violationNodeLimit]
	}
	ids := make([]string, 0, len(ordered))
	for _, node := range ordered {
		ids = append(ids, node.ID)
	}
	return ids
}

func modifierOperandIDs(nodes []any) map[string]bool {
	ids := map[string]bool{}
	for _, value := range nodes {
		node, ok := object(value)
		if !ok || node["type"] != "mesh" {
			continue
		}
		modifiers, _ := array(node["modifiers"])
		for _, value := range modifiers {
			modifier, _ := object(value)
			kind, _ := modifier["type"].(string)
			if kind == "boolean" || kind == "clip" {
				if id, ok := modifier["operandNodeId"].(string); ok {
					ids[id] = true
				}
			}
		}
	}
	return ids
}

func estimateWithModifiers(base int, geometry map[string]any, modifiers []any) int {
	triangles := base
	hasBoolean := false
	shape, _ := geometry["shape"].(string)
	for _, value := range modifiers {
		modifier, _ := object(value)
		if modifier["enabled"] == false {
			continue
		}
		kind, _ := modifier["type"].(string)
		switch kind {
		case "mirror":
			triangles *= 2
		case "array":
			count := roundedModifierNumber(modifier, "count", 2, 1, 50)
			triangles *= count
		case "solidify":
			triangles = triangles*2 + int(math.Ceil(float64(base)/2))
		case "subdivision":
			levels := roundedModifierNumber(modifier, "levels", 1, 1, 3)
			triangles *= int(math.Pow(4, float64(levels)))
		case "boolean":
			hasBoolean = true
			operand := maxInt(1, int(math.Round(float64(base)*0.5)))
			operation, _ := modifier["operation"].(string)
			if operation == "union" {
				triangles += operand
			} else if operation == "intersect" {
				triangles = maxInt(1, minInt(triangles, operand))
			} else {
				triangles += int(math.Round(float64(operand) * 0.15))
			}
		case "clip":
			triangles = int(math.Ceil(float64(triangles) * 1.5))
		case "bevel":
			if !hasBoolean && shape == "box" {
				segments := roundedModifierNumber(modifier, "segments", 2, 1, 16)
				triangles = 12 * (2*segments + 1) * (2*segments + 1)
			}
		}
	}
	return triangles
}

func roundedModifierNumber(modifier map[string]any, key string, fallback, min, max int) int {
	value, ok := number(modifier[key])
	if !ok {
		return fallback
	}
	return minInt(max, maxInt(min, int(math.Round(value))))
}

func estimateSweepTriangles(geometry map[string]any) int {
	tubular := clampedGeometryInt(geometry, "tubularSegments", 48, 2, 256)
	radial := clampedGeometryInt(geometry, "radialSegments", 8, 3, 32)
	triangles := tubular * radial * 2
	if geometry["closed"] != true {
		triangles += radial * 2
	}
	return triangles
}

func clampedGeometryInt(geometry map[string]any, key string, fallback, min, max int) int {
	value, ok := number(geometry[key])
	if !ok {
		return fallback
	}
	return minInt(max, maxInt(min, int(math.Round(value))))
}

func expandLinkedNodes(nodes []any) []any {
	byID := map[string]map[string]any{}
	children := map[string][]map[string]any{}
	for _, value := range nodes {
		node, ok := object(value)
		if !ok {
			continue
		}
		id, _ := node["id"].(string)
		byID[id] = node
		parent, _ := node["parentId"].(string)
		children[parent] = append(children[parent], node)
	}
	var descendants func(string, map[string]bool) []map[string]any
	descendants = func(root string, seen map[string]bool) []map[string]any {
		result := []map[string]any{}
		for _, child := range children[root] {
			id, _ := child["id"].(string)
			if seen[id] {
				continue
			}
			seen[id] = true
			result = append(result, child)
			if child["type"] == "group" {
				result = append(result, descendants(id, seen)...)
			}
		}
		return result
	}
	// terminalOf 沿 linkedSourceId 穿透链式引用到最终普通 group；缺失/非组/成环返回 ""。
	terminalOf := func(start string) string {
		current := start
		seen := map[string]bool{}
		for {
			if current == "" || seen[current] {
				return ""
			}
			seen[current] = true
			node := byID[current]
			if node == nil || node["type"] != "group" {
				return ""
			}
			next, _ := node["linkedSourceId"].(string)
			if next == "" {
				return current
			}
			current = next
		}
	}

	canonical, appended := []any{}, []any{}
	budgetLeft := func() int {
		return maxInt(0, MaxLinkedExpansionNodes-len(canonical)-len(appended))
	}

	// emitSource 递归发射源组子树；遇到子树内的链接组时继续展开其最终源，
	// 口径与 TS expandLinkedInstances 一致（嵌套/链式链接的三角面与灯光不重不漏）。
	var emitSource func(sourceID, namespaceID, parentID string, stack map[string]bool)
	emitSource = func(sourceID, namespaceID, parentID string, stack map[string]bool) {
		if stack[sourceID] || budgetLeft() <= 0 {
			return
		}
		stack[sourceID] = true
		sourceNodes := descendants(sourceID, map[string]bool{})
		if len(sourceNodes) == 0 {
			delete(stack, sourceID)
			return
		}
		idMap := map[string]string{sourceID: parentID}
		for _, descendant := range sourceNodes {
			id, _ := descendant["id"].(string)
			idMap[id] = "linked:" + namespaceID + ":" + id
		}
		type nestedRef struct {
			sourceID  string
			virtualID string
		}
		var nested []nestedRef
		for _, descendant := range sourceNodes {
			if budgetLeft() <= 0 {
				break
			}
			id, _ := descendant["id"].(string)
			virtualID := idMap[id]
			clone := cloneObject(descendant)
			clone["id"] = virtualID
			rawParent, _ := descendant["parentId"].(string)
			if rawParent == sourceID {
				clone["parentId"] = parentID
			} else if mapped := idMap[rawParent]; mapped != "" {
				clone["parentId"] = mapped
			} else {
				clone["parentId"] = parentID
			}
			if modifiers, ok := array(clone["modifiers"]); ok {
				for _, value := range modifiers {
					modifier, _ := object(value)
					operand, _ := modifier["operandNodeId"].(string)
					if mapped := idMap[operand]; mapped != "" {
						modifier["operandNodeId"] = mapped
					}
				}
			}
			if linked, _ := clone["linkedSourceId"].(string); linked != "" {
				// 虚拟组去掉链接标记，嵌套源内容在下方递归发射。
				delete(clone, "linkedSourceId")
				nested = append(nested, nestedRef{sourceID: linked, virtualID: virtualID})
			}
			appended = append(appended, clone)
		}
		for _, ref := range nested {
			terminal := terminalOf(ref.sourceID)
			if terminal == "" || stack[terminal] {
				continue
			}
			emitSource(terminal, ref.virtualID, ref.virtualID, stack)
		}
		delete(stack, sourceID)
	}

	for _, value := range nodes {
		node, ok := object(value)
		if !ok {
			canonical = append(canonical, value)
			continue
		}
		sourceID, _ := node["linkedSourceId"].(string)
		if node["type"] != "group" || sourceID == "" {
			canonical = append(canonical, value)
			continue
		}
		source := byID[sourceID]
		if source == nil || source["type"] != "group" {
			canonical = append(canonical, value)
			continue
		}
		instance := cloneObject(node)
		delete(instance, "linkedSourceId")
		canonical = append(canonical, instance)
		instanceID, _ := node["id"].(string)
		terminal := terminalOf(sourceID)
		if terminal == "" {
			continue
		}
		emitSource(terminal, instanceID, instanceID, map[string]bool{})
	}
	return append(canonical, appended...)
}
