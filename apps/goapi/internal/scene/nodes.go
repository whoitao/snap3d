package scene

import (
	"math"
	"sort"
	"strings"
)

func (v *sceneValidator) validateNodes(value any, v3 bool, maxNodes int) {
	nodes, ok := array(value)
	if !ok {
		v.add("nodes", "Invalid input: expected array, received "+typeName(value))
		return
	}
	if len(nodes) > maxNodes {
		v.add("nodes", "节点数量不能超过 "+itoa(maxNodes))
	}
	for index, value := range nodes {
		path := "nodes." + itoa(index)
		node, ok := object(value)
		if !ok {
			v.add(path, "Invalid input: expected object, received "+typeName(value))
			continue
		}
		kind, _ := node["type"].(string)
		if !enum(kind, "group", "mesh", "light", "camera") {
			v.add(path+".type", "节点类型不合法")
			continue
		}
		base := []string{"id", "type", "name", "parentId", "transform", "visible", "locked", "collectionId"}
		var allowed []string
		switch kind {
		case "group":
			allowed = append(base, "linkedSourceId")
			if v3 {
				allowed = append(allowed, "autoDoor", "motion", "explode")
			}
		case "mesh":
			allowed = append(base, "geometry", "materialId", "castShadow", "receiveShadow")
			if v3 {
				allowed = append(allowed, "modifiers", "materialSlots", "groupSlots", "faceSlots", "autoDoor", "motion", "explode")
			}
		case "light":
			allowed = append(base, "light")
		case "camera":
			allowed = append(base, "camera")
		}
		v.exactKeys(node, path, allowed)
		if kind == "camera" {
			v.validateID(node, "id", path+".id", cameraIDPattern, "相机 ID 必须以 cam_ 开头")
		} else {
			v.validateID(node, "id", path+".id", nodeIDPattern, "节点 ID 必须以 n_ 开头")
		}
		v.validateString(node, "name", path+".name", 1, 120, true)
		v.validateNullableID(node, "parentId", path+".parentId", nodeIDPattern, "节点 ID 必须以 n_ 开头")
		v.validateTransform(node["transform"], path+".transform")
		v.validateBool(node, "visible", path+".visible")
		v.validateBool(node, "locked", path+".locked")
		if _, exists := node["collectionId"]; exists {
			v.validateNullableID(node, "collectionId", path+".collectionId", collectionIDPattern, "集合 ID 必须以 col_ 开头")
		}

		switch kind {
		case "group":
			if _, exists := node["linkedSourceId"]; exists {
				v.validateID(node, "linkedSourceId", path+".linkedSourceId", nodeIDPattern, "节点 ID 必须以 n_ 开头")
			}
		case "mesh":
			v.validateGeometry(node["geometry"], path+".geometry", v3)
			v.validateNullableID(node, "materialId", path+".materialId", materialIDPattern, "材质 ID 必须以 mat_ 开头")
			v.validateBool(node, "castShadow", path+".castShadow")
			v.validateBool(node, "receiveShadow", path+".receiveShadow")
			if v3 {
				v.validateMeshExtensions(node, path)
			}
		case "light":
			v.validateLight(node["light"], path+".light", v3)
		case "camera":
			v.validateCamera(node["camera"], path+".camera")
		}
	}
}

func (v *sceneValidator) validateTransform(value any, path string) {
	transform, ok := object(value)
	if !ok {
		v.add(path, "Invalid input: expected object, received "+typeName(value))
		return
	}
	v.exactKeys(transform, path, []string{"position", "rotation", "scale"})
	v.validateNumberArray(transform["position"], path+".position", 3, math.Inf(-1), math.Inf(1), false)
	v.validateNumberArray(transform["rotation"], path+".rotation", 4, math.Inf(-1), math.Inf(1), false)
	if rotation, ok := array(transform["rotation"]); ok && len(rotation) == 4 {
		length := 0.0
		valid := true
		for _, value := range rotation {
			component, ok := number(value)
			if !ok {
				valid = false
				break
			}
			length += component * component
		}
		if valid && math.Abs(math.Sqrt(length)-1) >= 0.01 {
			v.add(path+".rotation", "四元数长度必须为 1")
		}
	}
	v.validateNumberArray(transform["scale"], path+".scale", 3, math.SmallestNonzeroFloat64, math.Inf(1), false)
}

func (v *sceneValidator) validateLight(value any, path string, v3 bool) {
	light, ok := object(value)
	if !ok {
		v.add(path, "Invalid input: expected object, received "+typeName(value))
		return
	}
	allowed := []string{"kind", "color", "intensity", "target", "castShadow", "distance", "angle", "penumbra", "width", "height", "colorTemperature", "ies", "linkNodeIds", "linkCollectionIds"}
	if v3 {
		allowed = append(allowed, "groundColor")
	}
	v.exactKeys(light, path, allowed)
	if !enum(light["kind"], "ambient", "hemisphere", "directional", "point", "spot", "rectArea") {
		v.add(path+".kind", "灯光类型不合法")
	}
	v.validateColor(light, "color", path+".color")
	v.validateNumber(light, "intensity", path+".intensity", 0, 50, false)
	v.validateNumberArray(light["target"], path+".target", 3, math.Inf(-1), math.Inf(1), false)
	v.validateBool(light, "castShadow", path+".castShadow")
	optionalPositive := map[string]float64{"distance": 1000, "width": 20, "height": 20}
	for key, maximum := range optionalPositive {
		if _, exists := light[key]; exists {
			v.validateNumber(light, key, path+"."+key, math.SmallestNonzeroFloat64, maximum, false)
		}
	}
	if _, exists := light["angle"]; exists {
		v.validateNumber(light, "angle", path+".angle", 0.01, math.Pi/2, false)
	}
	if _, exists := light["penumbra"]; exists {
		v.validateNumber(light, "penumbra", path+".penumbra", 0, 1, false)
	}
	if _, exists := light["colorTemperature"]; exists {
		v.validateNumber(light, "colorTemperature", path+".colorTemperature", 1000, 20000, true)
	}
	if _, exists := light["ies"]; exists && !enum(light["ies"], "off", "downlight", "wallwash", "spot") {
		v.add(path+".ies", "IES 预设不合法")
	}
	v.validateIDArray(light, "linkNodeIds", path+".linkNodeIds", nodeIDPattern, 100)
	v.validateIDArray(light, "linkCollectionIds", path+".linkCollectionIds", collectionIDPattern, 50)
	if _, exists := light["groundColor"]; exists {
		v.validateColor(light, "groundColor", path+".groundColor")
	}
}

func (v *sceneValidator) validateCamera(value any, path string) {
	camera, ok := object(value)
	if !ok {
		v.add(path, "Invalid input: expected object, received "+typeName(value))
		return
	}
	v.exactKeys(camera, path, []string{"kind", "fov", "near", "far", "target", "zoom"})
	if !enum(camera["kind"], "perspective", "orthographic") {
		v.add(path+".kind", "相机类型不合法")
	}
	v.validateNumber(camera, "fov", path+".fov", 10, 120, false)
	v.validateNumber(camera, "near", path+".near", math.SmallestNonzeroFloat64, math.Inf(1), false)
	v.validateNumber(camera, "far", path+".far", math.SmallestNonzeroFloat64, math.Inf(1), false)
	v.validateNumberArray(camera["target"], path+".target", 3, math.Inf(-1), math.Inf(1), false)
	if _, exists := camera["zoom"]; exists {
		v.validateNumber(camera, "zoom", path+".zoom", math.SmallestNonzeroFloat64, 100, false)
	}
}

func (v *sceneValidator) validateMeshExtensions(node map[string]any, path string) {
	if modifiers, exists := node["modifiers"]; exists {
		items, ok := array(modifiers)
		if !ok {
			v.add(path+".modifiers", "Invalid input: expected array")
		} else {
			if len(items) > 8 {
				v.add(path+".modifiers", "每个网格最多 8 个修改器")
			}
			seen := map[string]bool{}
			for index, value := range items {
				modifier, ok := object(value)
				modifierPath := path + ".modifiers." + itoa(index)
				if !ok {
					v.add(modifierPath, "Invalid input: expected object")
					continue
				}
				kind, _ := modifier["type"].(string)
				if !enum(kind, "boolean", "clip", "bevel", "mirror", "array", "solidify", "subdivision") {
					v.add(modifierPath+".type", "修改器类型不合法")
				}
				id, _ := modifier["id"].(string)
				if id == "" {
					v.add(modifierPath+".id", "修改器 ID 不能为空")
				}
				if seen[id] {
					v.add(modifierPath+".id", "修改器 ID 重复："+id)
				}
				seen[id] = true
				if kind == "boolean" || kind == "clip" {
					v.validateID(modifier, "operandNodeId", modifierPath+".operandNodeId", nodeIDPattern, "节点 ID 必须以 n_ 开头")
				}
			}
		}
	}
	v.validateIDArray(node, "materialSlots", path+".materialSlots", materialIDPattern, 8)
	for _, key := range []string{"groupSlots", "faceSlots"} {
		if value, exists := node[key]; exists {
			items, ok := array(value)
			maximum := 64
			if key == "faceSlots" {
				maximum = 20000
			}
			if !ok || len(items) > maximum {
				v.add(path+"."+key, "材质槽索引数组不合法")
				continue
			}
			for index, item := range items {
				slot, ok := integer(item)
				if !ok || slot < 0 || slot > 7 {
					v.add(path+"."+key+"."+itoa(index), "材质槽索引必须在 0–7 之间")
				}
			}
		}
	}
}

func (v *sceneValidator) validateIDArray(object map[string]any, key, path string, pattern interface{ MatchString(string) bool }, maximum int) {
	value, exists := object[key]
	if !exists {
		return
	}
	items, ok := array(value)
	if !ok || len(items) > maximum {
		v.add(path, "ID 数组不合法或超过上限")
		return
	}
	for index, item := range items {
		id, ok := item.(string)
		if !ok || !pattern.MatchString(id) {
			v.add(path+"."+itoa(index), "ID 不合法")
		}
	}
}

func (v *sceneValidator) validateStructure(scene map[string]any, maxShadowLights int) {
	nodes, _ := array(scene["nodes"])
	materials, _ := object(scene["materials"])
	byID := map[string]map[string]any{}
	indexByID := map[string]int{}
	shadowLights := 0
	shadowIDs := make([]string, 0)
	for index, value := range nodes {
		node, _ := object(value)
		id, _ := node["id"].(string)
		if _, exists := byID[id]; exists {
			v.add("nodes."+itoa(index)+".id", "节点 ID 重复")
		}
		byID[id] = node
		indexByID[id] = index
		if node["type"] == "light" {
			if light, ok := object(node["light"]); ok && light["castShadow"] == true {
				shadowLights++
				if len(shadowIDs) < 10 {
					shadowIDs = append(shadowIDs, id)
				}
			}
		}
	}
	for index, value := range nodes {
		node, _ := object(value)
		id, _ := node["id"].(string)
		parentID, _ := node["parentId"].(string)
		if node["parentId"] != nil {
			parent := byID[parentID]
			if parent == nil {
				v.add("nodes."+itoa(index)+".parentId", "父节点不存在")
			} else if parent["type"] != "group" {
				v.add("nodes."+itoa(index)+".parentId", "父节点必须是 group")
			}
		}
		if node["type"] == "mesh" && node["materialId"] != nil {
			materialID, _ := node["materialId"].(string)
			if _, exists := materials[materialID]; !exists {
				v.add("nodes."+itoa(index)+".materialId", "材质引用不存在")
			}
		}
		visited := map[string]bool{id: true}
		cursor := parentID
		for cursor != "" {
			if visited[cursor] {
				v.add("nodes."+itoa(index)+".parentId", "父子关系不能形成环")
				break
			}
			visited[cursor] = true
			parent := byID[cursor]
			if parent == nil || parent["parentId"] == nil {
				break
			}
			cursor, _ = parent["parentId"].(string)
		}
		if node["type"] == "camera" {
			camera, _ := object(node["camera"])
			near, _ := number(camera["near"])
			far, _ := number(camera["far"])
			if far <= near {
				v.add("nodes."+itoa(index)+".camera.far", "相机远裁剪面必须大于近裁剪面")
			}
		}
	}
	if shadowLights > maxShadowLights {
		v.add("nodes", "阴影灯不能超过 "+itoa(maxShadowLights)+" 盏")
	}
	if editor, ok := object(scene["editor"]); ok && editor["activeCameraId"] != nil {
		cameraID, _ := editor["activeCameraId"].(string)
		camera := byID[cameraID]
		if camera == nil || camera["type"] != "camera" {
			v.add("editor.activeCameraId", "活动相机不存在")
		}
	}
	v.validateCollectionStructure(scene, nodes)
	v.validateLinkedStructure(nodes, byID, indexByID)
	v.validateModifierStructure(nodes, byID)
	v.validateAnimationReferences(scene, byID)
}

func (v *sceneValidator) validateCollectionStructure(scene map[string]any, nodes []any) {
	collections, _ := array(scene["collections"])
	byID := map[string]map[string]any{}
	for index, value := range collections {
		collection, _ := object(value)
		id, _ := collection["id"].(string)
		if _, exists := byID[id]; exists {
			v.add("collections."+itoa(index)+".id", "集合 ID 重复")
		}
		byID[id] = collection
	}
	for index, value := range collections {
		collection, _ := object(value)
		id, _ := collection["id"].(string)
		parentID, _ := collection["parentId"].(string)
		if collection["parentId"] == nil {
			continue
		}
		if byID[parentID] == nil {
			v.add("collections."+itoa(index)+".parentId", "父集合不存在")
			continue
		}
		visited := map[string]bool{id: true}
		cursor := parentID
		for cursor != "" {
			if visited[cursor] {
				v.add("collections."+itoa(index)+".parentId", "集合父子关系不能形成环")
				break
			}
			visited[cursor] = true
			parent := byID[cursor]
			if parent == nil || parent["parentId"] == nil {
				break
			}
			cursor, _ = parent["parentId"].(string)
		}
	}
	for index, value := range nodes {
		node, _ := object(value)
		collectionID, _ := node["collectionId"].(string)
		if collectionID != "" && byID[collectionID] == nil {
			v.add("nodes."+itoa(index)+".collectionId", "节点引用了不存在的集合")
		}
	}
}

func (v *sceneValidator) validateLinkedStructure(nodes []any, byID map[string]map[string]any, indexByID map[string]int) {
	children := map[string][]string{}
	for _, value := range nodes {
		node, _ := object(value)
		id, _ := node["id"].(string)
		parent, _ := node["parentId"].(string)
		children[parent] = append(children[parent], id)
	}
	var subtree func(string, map[string]bool) []string
	subtree = func(root string, seen map[string]bool) []string {
		if seen[root] {
			return nil
		}
		seen[root] = true
		result := []string{root}
		for _, child := range children[root] {
			result = append(result, subtree(child, seen)...)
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

	for index, value := range nodes {
		node, _ := object(value)
		if node["type"] != "group" {
			continue
		}
		sourceID, _ := node["linkedSourceId"].(string)
		if sourceID == "" {
			continue
		}
		path := "nodes." + itoa(index) + ".linkedSourceId"
		id, _ := node["id"].(string)
		source := byID[sourceID]
		if source == nil {
			v.add(path, "链接源组件不存在")
			continue
		}
		if source["type"] != "group" {
			v.add(path, "链接源必须是 group")
			continue
		}
		if sourceID == id {
			v.add(path, "链接实例不能引用自身")
			continue
		}
		if len(children[id]) > 0 {
			v.add("nodes."+itoa(index), "链接实例不能有子节点；请编辑源组件")
		}
		members := subtree(sourceID, map[string]bool{})
		memberSet := map[string]bool{}
		for _, member := range members {
			memberSet[member] = true
		}
		if memberSet[id] {
			v.add(path, "链接源不能是链接实例的后代")
			continue
		}
		// 修改器操作数闭合按「直接源子树」校验；链式引用由被引用的实例节点各自负责。
		for _, member := range members {
			candidate := byID[member]
			if candidate == nil {
				continue
			}
			if modifiers, ok := array(candidate["modifiers"]); ok {
				for _, value := range modifiers {
					modifier, _ := object(value)
					operand, _ := modifier["operandNodeId"].(string)
					if operand != "" && !memberSet[operand] {
						v.add("nodes."+itoa(indexByID[member])+".modifiers", "链接源组件内的修改器操作数必须位于同一组件内")
					}
				}
			}
		}
	}

	// detectCycles 对有向图中仍在当前递归栈上的回边各报告一次（按环签名去重）。
	detectCycles := func(edges map[string][]string, message string) {
		state := map[string]int{} // 0 未访问 / 1 在栈上 / 2 完成
		reported := map[string]bool{}
		var stack []string
		var visit func(string)
		visit = func(id string) {
			state[id] = 1
			stack = append(stack, id)
			for _, target := range edges[id] {
				switch state[target] {
				case 0:
					visit(target)
				case 1:
					start := -1
					for i, item := range stack {
						if item == target {
							start = i
							break
						}
					}
					if start < 0 {
						continue
					}
					cycle := append([]string{}, stack[start:]...)
					sorted := append([]string{}, cycle...)
					sort.Strings(sorted)
					signature := strings.Join(sorted, ">")
					if reported[signature] {
						continue
					}
					reported[signature] = true
					first := cycle[0]
					v.add("nodes."+itoa(indexByID[first])+".linkedSourceId", message)
				}
			}
			stack = stack[:len(stack)-1]
			state[id] = 2
		}
		for id := range edges {
			if state[id] == 0 {
				visit(id)
			}
		}
	}

	// 1) 链接指针环：仅当直接源本身也是链接节点时才有边（普通 group 是链终点）。
	pointerEdges := map[string][]string{}
	for _, value := range nodes {
		node, _ := object(value)
		if node["type"] != "group" {
			continue
		}
		sourceID, _ := node["linkedSourceId"].(string)
		if sourceID == "" {
			continue
		}
		if source := byID[sourceID]; source != nil {
			if linked, _ := source["linkedSourceId"].(string); linked != "" {
				id, _ := node["id"].(string)
				pointerEdges[id] = []string{sourceID}
			}
		}
	}
	detectCycles(pointerEdges, "链接实例的引用链不能形成循环")

	// 2) 嵌套展开环：实例 -> 其最终源规范子树内包含的内层链接实例。
	containmentEdges := map[string][]string{}
	for _, value := range nodes {
		node, _ := object(value)
		if node["type"] != "group" {
			continue
		}
		sourceID, _ := node["linkedSourceId"].(string)
		if sourceID == "" {
			continue
		}
		id, _ := node["id"].(string)
		terminal := terminalOf(sourceID)
		if terminal == "" {
			continue
		}
		var nested []string
		for _, member := range subtree(terminal, map[string]bool{}) {
			if member == terminal {
				continue
			}
			candidate := byID[member]
			if candidate == nil {
				continue
			}
			if linked, _ := candidate["linkedSourceId"].(string); linked != "" {
				nested = append(nested, member)
			}
		}
		if len(nested) > 0 {
			containmentEdges[id] = nested
		}
	}
	detectCycles(containmentEdges, "嵌套链接展开不能形成循环（链接实例不能位于自己引用的源组件内部）")

	// 3) 递归展开预算：口径与 TS expandLinkedInstances 一致（含嵌套层复制的后代节点）。
	contentMemo := map[string]int{}
	var countContent func(string, map[string]bool) int
	countContent = func(groupID string, stack map[string]bool) int {
		if total, ok := contentMemo[groupID]; ok {
			return total
		}
		if stack[groupID] {
			return 0
		}
		stack[groupID] = true
		total := 0
		for _, childID := range children[groupID] {
			total++
			child := byID[childID]
			if child == nil || child["type"] != "group" {
				continue
			}
			if link, _ := child["linkedSourceId"].(string); link != "" {
				if terminal := terminalOf(link); terminal != "" {
					total += countContent(terminal, stack)
				}
			} else {
				total += countContent(childID, stack)
			}
		}
		delete(stack, groupID)
		contentMemo[groupID] = total
		return total
	}
	expandedCount := len(nodes)
	for _, value := range nodes {
		node, _ := object(value)
		if node["type"] != "group" {
			continue
		}
		sourceID, _ := node["linkedSourceId"].(string)
		if sourceID == "" {
			continue
		}
		if terminal := terminalOf(sourceID); terminal != "" {
			expandedCount += countContent(terminal, map[string]bool{})
		}
	}
	if expandedCount > MaxLinkedExpansionNodes {
		v.add("nodes", "链接实例展开后的节点数量不能超过 "+itoa(MaxLinkedExpansionNodes))
	}
}

func (v *sceneValidator) validateModifierStructure(nodes []any, byID map[string]map[string]any) {
	edges := map[string][]string{}
	for nodeIndex, value := range nodes {
		node, _ := object(value)
		if node["type"] != "mesh" {
			continue
		}
		id, _ := node["id"].(string)
		modifiers, _ := array(node["modifiers"])
		for modifierIndex, value := range modifiers {
			modifier, _ := object(value)
			kind, _ := modifier["type"].(string)
			if kind != "boolean" && kind != "clip" {
				continue
			}
			operandID, _ := modifier["operandNodeId"].(string)
			path := "nodes." + itoa(nodeIndex) + ".modifiers." + itoa(modifierIndex) + ".operandNodeId"
			if operandID == id {
				v.add(path, "操作数不能是自身")
				continue
			}
			operand := byID[operandID]
			if operand == nil || operand["type"] != "mesh" {
				v.add(path, "操作数不存在或不是网格："+operandID)
				continue
			}
			edges[id] = append(edges[id], operandID)
		}
		for _, key := range []string{"groupSlots", "faceSlots"} {
			slots, exists := node[key]
			if !exists {
				continue
			}
			materialSlots, _ := array(node["materialSlots"])
			if _, hasMaterials := node["materialSlots"]; !hasMaterials {
				v.add("nodes."+itoa(nodeIndex)+"."+key, key+" 需要同时提供 materialSlots")
				continue
			}
			for index, value := range slots.([]any) {
				slot, _ := integer(value)
				if slot >= len(materialSlots) {
					v.add("nodes."+itoa(nodeIndex)+"."+key+"."+itoa(index), "槽索引超出材质槽数量")
				}
			}
		}
	}
	state := map[string]int{}
	var visit func(string)
	visit = func(id string) {
		if state[id] == 2 {
			return
		}
		if state[id] == 1 {
			v.add("nodes.modifiers", "修改器存在循环引用："+id)
			return
		}
		state[id] = 1
		for _, next := range edges[id] {
			visit(next)
		}
		state[id] = 2
	}
	ids := make([]string, 0, len(edges))
	for id := range edges {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	for _, id := range ids {
		visit(id)
	}
}
