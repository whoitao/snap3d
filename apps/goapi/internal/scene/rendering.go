package scene

import "math"

func (v *sceneValidator) validateCollections(value any) {
	if value == nil {
		return
	}
	collections, ok := array(value)
	if !ok {
		v.add("collections", "Invalid input: expected array")
		return
	}
	if len(collections) > DefaultMaxCollections {
		v.add("collections", "集合数量不能超过 "+itoa(DefaultMaxCollections))
	}
	for index, value := range collections {
		path := "collections." + itoa(index)
		collection, ok := object(value)
		if !ok {
			v.add(path, "Invalid input: expected object")
			continue
		}
		v.exactKeys(collection, path, []string{"id", "name", "parentId", "visible", "locked"})
		v.validateID(collection, "id", path+".id", collectionIDPattern, "集合 ID 必须以 col_ 开头")
		v.validateString(collection, "name", path+".name", 1, 120, true)
		v.validateNullableID(collection, "parentId", path+".parentId", collectionIDPattern, "集合 ID 必须以 col_ 开头")
		v.validateBool(collection, "visible", path+".visible")
		v.validateBool(collection, "locked", path+".locked")
	}
}

func (v *sceneValidator) validateEditor(value any, v3 bool) {
	editor, ok := object(value)
	if !ok {
		v.add("editor", "Invalid input: expected object, received "+typeName(value))
		return
	}
	allowed := []string{"activeCameraId", "activeTool", "space", "grid", "snap"}
	if v3 {
		allowed = append(allowed, "bookmarks")
	}
	v.exactKeys(editor, "editor", allowed)
	v.validateNullableID(editor, "activeCameraId", "editor.activeCameraId", cameraIDPattern, "相机 ID 必须以 cam_ 开头")
	if !enum(editor["activeTool"], "translate", "rotate", "scale") {
		v.add("editor.activeTool", "编辑工具不合法")
	}
	if !enum(editor["space"], "world", "local") {
		v.add("editor.space", "坐标空间不合法")
	}
	v.validateBool(editor, "grid", "editor.grid")
	snap, ok := object(editor["snap"])
	if !ok {
		v.add("editor.snap", "Invalid input: expected object")
	} else {
		v.exactKeys(snap, "editor.snap", []string{"translate", "rotate", "scale"})
		v.validateNumber(snap, "translate", "editor.snap.translate", math.SmallestNonzeroFloat64, 1000, false)
		v.validateNumber(snap, "rotate", "editor.snap.rotate", math.SmallestNonzeroFloat64, 360, false)
		v.validateNumber(snap, "scale", "editor.snap.scale", math.SmallestNonzeroFloat64, 100, false)
	}
	if bookmarks, exists := editor["bookmarks"]; exists {
		items, ok := array(bookmarks)
		if !ok {
			v.add("editor.bookmarks", "Invalid input: expected array")
		} else if len(items) > 20 {
			v.add("editor.bookmarks", "视角书签不能超过 20 条")
		}
	}
}

func (v *sceneValidator) validateRendering(value any, v3 bool) {
	rendering, ok := object(value)
	if !ok {
		v.add("rendering", "Invalid input: expected object")
		return
	}
	allowed := []string{"version", "shadows", "ground", "walk"}
	if v3 {
		allowed = append(allowed, "postProcessing")
	}
	v.exactKeys(rendering, "rendering", allowed)
	if version, ok := integer(rendering["version"]); !ok || version != 1 {
		v.add("rendering.version", "渲染配置版本必须为 1")
	}
	shadowAllowed := []string{"enabled", "mapSize"}
	if v3 {
		shadowAllowed = append(shadowAllowed, "type", "radius")
	}
	shadows, ok := object(rendering["shadows"])
	if !ok {
		v.add("rendering.shadows", "Invalid input: expected object")
	} else {
		v.exactKeys(shadows, "rendering.shadows", shadowAllowed)
		v.validateBool(shadows, "enabled", "rendering.shadows.enabled")
		if size, ok := integer(shadows["mapSize"]); !ok || !enumInt(size, 512, 1024, 2048, 4096) {
			v.add("rendering.shadows.mapSize", "阴影贴图尺寸不合法")
		}
		if v3 {
			if !enum(shadows["type"], "pcfsoft", "vsm") {
				v.add("rendering.shadows.type", "阴影类型不合法")
			}
			v.validateNumber(shadows, "radius", "rendering.shadows.radius", 0, 50, false)
		}
	}
	ground, ok := object(rendering["ground"])
	if !ok {
		v.add("rendering.ground", "Invalid input: expected object")
	} else {
		v.exactKeys(ground, "rendering.ground", []string{"enabled", "color", "size"})
		v.validateBool(ground, "enabled", "rendering.ground.enabled")
		v.validateColor(ground, "color", "rendering.ground.color")
		v.validateNumber(ground, "size", "rendering.ground.size", math.SmallestNonzeroFloat64, 10000, false)
	}
	if walk, exists := rendering["walk"]; exists {
		v.validateWalk(walk)
	}
	if post, exists := rendering["postProcessing"]; exists {
		v.validatePostProcessing(post)
	}
}

func (v *sceneValidator) validateWalk(value any) {
	walk, ok := object(value)
	if !ok {
		v.add("rendering.walk", "Invalid input: expected object")
		return
	}
	v.exactKeys(walk, "rendering.walk", []string{"mode", "start"})
	if !enum(walk["mode"], "auto", "enabled", "disabled") {
		v.add("rendering.walk.mode", "漫游模式不合法")
	}
	if start, exists := walk["start"]; exists && start != nil {
		object, ok := object(start)
		if !ok {
			v.add("rendering.walk.start", "Invalid input: expected object or null")
			return
		}
		v.exactKeys(object, "rendering.walk.start", []string{"position", "target"})
		v.validateNumberArray(object["position"], "rendering.walk.start.position", 3, math.Inf(-1), math.Inf(1), false)
		v.validateNumberArray(object["target"], "rendering.walk.start.target", 3, math.Inf(-1), math.Inf(1), false)
	}
}

func (v *sceneValidator) validatePostProcessing(value any) {
	post, ok := object(value)
	if !ok {
		v.add("rendering.postProcessing", "Invalid input: expected object")
		return
	}
	v.exactKeys(post, "rendering.postProcessing", []string{"version", "enabled", "quality", "effects"})
	if version, ok := integer(post["version"]); !ok || version != 1 {
		v.add("rendering.postProcessing.version", "后处理版本必须为 1")
	}
	v.validateBool(post, "enabled", "rendering.postProcessing.enabled")
	if !enum(post["quality"], "low", "medium", "high") {
		v.add("rendering.postProcessing.quality", "后处理质量不合法")
	}
	effects, ok := array(post["effects"])
	if !ok {
		v.add("rendering.postProcessing.effects", "Invalid input: expected array")
		return
	}
	if len(effects) > 5 {
		v.add("rendering.postProcessing.effects", "后处理效果不能超过 5 个")
	}
	seen := map[string]bool{}
	for index, value := range effects {
		effect, ok := object(value)
		if !ok {
			v.add("rendering.postProcessing.effects."+itoa(index), "Invalid input: expected object")
			continue
		}
		kind, _ := effect["type"].(string)
		if !enum(kind, "bloom", "ssao", "dof", "vignette", "smaa") {
			v.add("rendering.postProcessing.effects."+itoa(index)+".type", "后处理效果不合法")
		}
		if seen[kind] {
			v.add("rendering.postProcessing.effects."+itoa(index)+".type", "后处理效果 "+kind+" 不能重复")
		}
		seen[kind] = true
	}
}

func (v *sceneValidator) validateAnimation(value any) {
	if value == nil {
		return
	}
	animation, ok := object(value)
	if !ok {
		v.add("animation", "Invalid input: expected object")
		return
	}
	v.exactKeys(animation, "animation", []string{"duration", "loop", "tracks", "cameraCuts"})
	v.validateNumber(animation, "duration", "animation.duration", 0.1, 600, false)
	v.validateBool(animation, "loop", "animation.loop")
	duration, _ := number(animation["duration"])
	tracks, ok := array(animation["tracks"])
	if !ok {
		v.add("animation.tracks", "Invalid input: expected array")
		return
	}
	if len(tracks) > 200 {
		v.add("animation.tracks", "动画轨道不能超过 200 条")
	}
	seen := map[string]bool{}
	totalKeyframes := 0
	components := map[string]int{"position": 3, "rotation": 4, "scale": 3, "material.color": 3, "material.opacity": 1}
	for index, value := range tracks {
		path := "animation.tracks." + itoa(index)
		track, ok := object(value)
		if !ok {
			v.add(path, "Invalid input: expected object")
			continue
		}
		v.exactKeys(track, path, []string{"nodeId", "property", "keyframes"})
		v.validateID(track, "nodeId", path+".nodeId", nodeIDPattern, "节点 ID 必须以 n_ 开头")
		property, _ := track["property"].(string)
		expected := components[property]
		if expected == 0 {
			v.add(path+".property", "动画属性不合法")
		}
		nodeID, _ := track["nodeId"].(string)
		key := nodeID + ":" + property
		if seen[key] {
			v.add(path, "同一节点的 "+property+" 只能有一条动画轨道")
		}
		seen[key] = true
		keyframes, ok := array(track["keyframes"])
		if !ok || len(keyframes) < 1 || len(keyframes) > 500 {
			v.add(path+".keyframes", "动画轨道需要 1–500 个关键帧")
			continue
		}
		totalKeyframes += len(keyframes)
		previous := -1.0
		for keyframeIndex, value := range keyframes {
			keyframePath := path + ".keyframes." + itoa(keyframeIndex)
			keyframe, ok := object(value)
			if !ok {
				v.add(keyframePath, "Invalid input: expected object")
				continue
			}
			v.exactKeys(keyframe, keyframePath, []string{"time", "value", "easing"})
			v.validateNumber(keyframe, "time", keyframePath+".time", 0, 600, false)
			time, _ := number(keyframe["time"])
			if time > duration {
				v.add(keyframePath+".time", "关键帧时间不能超过时长")
			}
			if keyframeIndex > 0 && time <= previous {
				v.add(keyframePath+".time", "关键帧时间必须严格递增")
			}
			previous = time
			if expected > 0 {
				v.validateNumberArray(keyframe["value"], keyframePath+".value", expected, math.Inf(-1), math.Inf(1), false)
			}
			if easing, exists := keyframe["easing"]; exists && !enum(easing, "linear", "easeIn", "easeOut", "easeInOut") {
				v.add(keyframePath+".easing", "关键帧缓动不合法")
			}
		}
	}
	if totalKeyframes > 20000 {
		v.add("animation.tracks", "关键帧总数不能超过 20000")
	}
	if cuts, exists := animation["cameraCuts"]; exists {
		items, ok := array(cuts)
		if !ok || len(items) > 100 {
			v.add("animation.cameraCuts", "相机切换必须是至多 100 项的数组")
			return
		}
		previous := -1.0
		for index, value := range items {
			path := "animation.cameraCuts." + itoa(index)
			cut, ok := object(value)
			if !ok {
				v.add(path, "Invalid input: expected object")
				continue
			}
			v.exactKeys(cut, path, []string{"time", "cameraId"})
			v.validateNumber(cut, "time", path+".time", 0, 600, false)
			v.validateID(cut, "cameraId", path+".cameraId", cameraIDPattern, "相机 ID 必须以 cam_ 开头")
			time, _ := number(cut["time"])
			if time > duration {
				v.add(path+".time", "相机切换时间不能超过时长")
			}
			if index > 0 && time <= previous {
				v.add(path+".time", "相机切换时间必须严格递增")
			}
			previous = time
		}
	}
}

func (v *sceneValidator) validateAnimationReferences(scene map[string]any, byID map[string]map[string]any) {
	animation, ok := object(scene["animation"])
	if !ok {
		return
	}
	tracks, _ := array(animation["tracks"])
	for index, value := range tracks {
		track, _ := object(value)
		nodeID, _ := track["nodeId"].(string)
		property, _ := track["property"].(string)
		node := byID[nodeID]
		if node == nil {
			v.add("animation.tracks."+itoa(index)+".nodeId", "动画节点不存在："+nodeID)
			continue
		}
		if property == "material.color" || property == "material.opacity" {
			if node["type"] != "mesh" {
				v.add("animation.tracks."+itoa(index)+".property", property+" 只能用于网格节点")
			} else if node["materialId"] == nil {
				v.add("animation.tracks."+itoa(index)+".property", "材质动画需要网格绑定材质")
			}
		}
	}
	cuts, _ := array(animation["cameraCuts"])
	for index, value := range cuts {
		cut, _ := object(value)
		cameraID, _ := cut["cameraId"].(string)
		camera := byID[cameraID]
		if camera == nil || camera["type"] != "camera" {
			v.add("animation.cameraCuts."+itoa(index)+".cameraId", "相机切换引用了不存在的相机："+cameraID)
		}
	}
}
