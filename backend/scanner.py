import cv2
import numpy as np
import json
import sys

class RubiksScanner:
    def __init__(self):
        # 1. Camera Setup
        self.cap = cv2.VideoCapture(0, cv2.CAP_AVFOUNDATION)
        if not self.cap.isOpened():
             self.cap = cv2.VideoCapture(0)

        if not self.cap.isOpened():
            print("Error: Cannot open webcam", file=sys.stderr)
            sys.exit(1)
        
        self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
        self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
        self.width = int(self.cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        self.height = int(self.cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        
        # --- THEME CONFIGURATION ---
        # Converted CSS Hex to BGR (Blue, Green, Red)
        # --bg-color-2: #302b63 -> (99, 43, 48) -> Used for Glass Tint
        # --bg-color-1: #0f0c29 -> (41, 12, 15) -> Used for Darker Elements if needed
        self.theme_glass_tint = (99, 43, 48)  # Deep Purple/Blue
        self.theme_border = (200, 200, 255)   # Slightly bluish-white for edge lighting

        # 2. UI Colors (BGR)
        self.colors = {
            'WHITE':  (255, 255, 255),
            'GREEN':  (0, 200, 0),
            'YELLOW': (0, 255, 255),
            'BLUE':   (200, 100, 0),
            'RED':    (0, 0, 200),
            'ORANGE': (0, 100, 255),
            'text':   (255, 255, 255),
        }
        
        self.char_to_color = {
            'W': 'WHITE', 'G': 'GREEN', 'Y': 'YELLOW', 
            'B': 'BLUE', 'R': 'RED', 'O': 'ORANGE', 
            '?': 'text', 'X': 'shadow'
        }

        # 3. Scan Order & Instructions
        self.face_order = ['WHITE', 'GREEN', 'YELLOW', 'BLUE', 'RED', 'ORANGE']

        self.instructions = {
            'WHITE':  "Hold WHITE to Camera (GREEN down)",
            'GREEN':  "Hold GREEN to Camera (WHITE up)",
            'YELLOW': "Hold YELLOW to Camera (GREEN up)",
            'BLUE':   "Hold BLUE to Camera (WHITE up)",
            'RED':    "Hold RED to Camera (WHITE up)",
            'ORANGE': "Hold ORANGE to Camera (WHITE up)"
        }

        self.cube_state = {}
        
        # 4. Grid Geometry
        self.box_size = 85
        self.gap = 140
        grid_span = (2 * self.gap) + self.box_size
        self.start_x = (self.width - grid_span) // 2
        self.start_y = (self.height - grid_span) // 2
        
        self.rois = []
        for r in range(3):
            for c in range(3):
                tl_x = self.start_x + c * self.gap
                tl_y = self.start_y + r * self.gap
                self.rois.append((tl_x, tl_y, self.box_size, self.box_size))

    def preprocess_frame(self, frame):
        return cv2.GaussianBlur(frame, (5, 5), 0)

    def get_color_name(self, hsv_val):
        h, s, v = hsv_val
        ORANGE_START = 6   
        YELLOW_START = 25   
        GREEN_START  = 55   
        BLUE_START   = 100  

        is_warm = (ORANGE_START <= h < GREEN_START)
        white_threshold = 40 if is_warm else 80
        is_glare = (v > 220 and s < 60)

        if s < white_threshold or is_glare: return 'W'
        if v < 40: return 'X'

        if h < ORANGE_START or h > 160: return 'R' 
        elif ORANGE_START <= h < YELLOW_START: return 'O'
        elif YELLOW_START <= h < GREEN_START: return 'Y'
        elif GREEN_START <= h < BLUE_START: return 'G'
        elif h >= BLUE_START: 
            if s > 140: return 'B'
            else: return 'W'
        return '?' 

    # --- UI HELPERS ---
    def draw_rounded_rect(self, img, pt1, pt2, color, thickness, r):
        """Draws the outline of a rectangle with rounded corners."""
        x1, y1 = pt1
        x2, y2 = pt2
        
        if r <= 0:
             cv2.rectangle(img, pt1, pt2, color, thickness, cv2.LINE_AA)
             return

        r = min(r, min(x2-x1, y2-y1)//2)

        # Lines
        cv2.line(img, (x1+r, y1), (x2-r, y1), color, thickness, cv2.LINE_AA)
        cv2.line(img, (x1+r, y2), (x2-r, y2), color, thickness, cv2.LINE_AA)
        cv2.line(img, (x1, y1+r), (x1, y2-r), color, thickness, cv2.LINE_AA)
        cv2.line(img, (x2, y1+r), (x2, y2-r), color, thickness, cv2.LINE_AA)

        # Arcs
        cv2.ellipse(img, (x1+r, y1+r), (r, r), 180, 0, 90, color, thickness, cv2.LINE_AA)
        cv2.ellipse(img, (x2-r, y1+r), (r, r), 270, 0, 90, color, thickness, cv2.LINE_AA)
        cv2.ellipse(img, (x2-r, y2-r), (r, r), 0, 0, 90, color, thickness, cv2.LINE_AA)
        cv2.ellipse(img, (x1+r, y2-r), (r, r), 90, 0, 90, color, thickness, cv2.LINE_AA)

    def draw_glass_panel(self, img, x, y, w, h, alpha=0.5, blur_radius=25, corner_radius=20):
        """
        Draws a frosted glass panel using the 'Deep Space' theme color.
        """
        y1, y2 = max(0, y), min(img.shape[0], y + h)
        x1, x2 = max(0, x), min(img.shape[1], x + w)
        if y1 >= y2 or x1 >= x2: return
        
        roi_w = x2 - x1
        roi_h = y2 - y1
        actual_r = min(corner_radius, min(roi_w, roi_h)//2)

        # 1. Create the base blurred image
        sub_img = img[y1:y2, x1:x2]
        blurred = cv2.GaussianBlur(sub_img, (blur_radius, blur_radius), 0)
        
        # 2. Create the Deep Space Tint (Solid Color Rect)
        # We use the theme_glass_tint defined in __init__
        tint_rect = np.full(blurred.shape, self.theme_glass_tint, dtype=np.uint8)
        
        # Blend blur with tint
        glass_texture = cv2.addWeighted(blurred, 1 - alpha, tint_rect, alpha, 0)

        # 3. Create Mask for Rounded Corners
        mask = np.zeros((roi_h, roi_w), dtype=np.uint8)
        if actual_r <= 0:
            mask[:,:] = 255
        else:
            # Filled shapes to create the mask
            cv2.rectangle(mask, (actual_r, 0), (roi_w-actual_r, roi_h), 255, -1)
            cv2.rectangle(mask, (0, actual_r), (roi_w, roi_h-actual_r), 255, -1)
            centers = [
                (actual_r, actual_r), (roi_w-actual_r, actual_r),
                (roi_w-actual_r, roi_h-actual_r), (actual_r, roi_h-actual_r)
            ]
            for center in centers:
                cv2.circle(mask, center, actual_r, 255, -1)

        # 4. Composite
        mask_3ch = cv2.merge([mask, mask, mask])
        composited = np.where(mask_3ch > 0, glass_texture, sub_img)
        img[y1:y2, x1:x2] = composited
        
        # 5. Draw Border (Theme Border Color)
        self.draw_rounded_rect(img, (x, y), (x+w, y+h), self.theme_border, 1, corner_radius)

    def draw_text_centered(self, img, text, center_x, center_y, scale=1.0, color=(255,255,255), thickness=2):
        font = cv2.FONT_HERSHEY_DUPLEX
        size = cv2.getTextSize(text, font, scale, thickness)[0]
        text_x = center_x - size[0] // 2
        text_y = center_y + size[1] // 2
        
        cv2.putText(img, text, (text_x, text_y), font, scale, color, thickness, cv2.LINE_AA)

    def scan(self):
        current_face_idx = 0
        
        while True:
            ret, raw_frame = self.cap.read()
            if not ret: break

            raw_frame = cv2.flip(raw_frame, 1)
            clean_frame = self.preprocess_frame(raw_frame)
            display_frame = clean_frame.copy() 
            hsv_frame = cv2.cvtColor(clean_frame, cv2.COLOR_BGR2HSV)
            
            face_name = self.face_order[current_face_idx]
            guide_text = self.instructions[face_name]
            
            # --- DRAW UI ---
            
            # Header (Deep Space Glass)
            # Increased alpha to 0.6 so the dark theme color is more visible
            self.draw_glass_panel(display_frame, 20, 20, 450, 100, alpha=0.6, corner_radius=20)
            
            title_color = self.colors.get(face_name, (255,255,255))
            cv2.putText(display_frame, "SCANNING", (40, 60), cv2.FONT_HERSHEY_DUPLEX, 0.8, (200,200,200), 1, cv2.LINE_AA)
            cv2.putText(display_frame, face_name, (40, 100), cv2.FONT_HERSHEY_DUPLEX, 1.2, title_color, 2, cv2.LINE_AA)

            # Footer (Deep Space Glass)
            self.draw_glass_panel(display_frame, 0, self.height - 80, self.width, 80, alpha=0.7, corner_radius=0)
            self.draw_text_centered(display_frame, guide_text, self.width // 2, self.height - 40, 0.7, (240,240,240), 1)

            # Grid Container (Lighter Tint)
            container_pad = 35
            self.draw_glass_panel(display_frame, 
                                  self.start_x - container_pad, 
                                  self.start_y - container_pad, 
                                  (self.gap*2 + self.box_size) + container_pad*2, 
                                  (self.gap*2 + self.box_size) + container_pad*2,
                                  alpha=0.4, # More transparent for the viewfinder
                                  corner_radius=25)

            temp_face_grid = []

            for (x, y, w, h_dim) in self.rois:
                cx, cy = x + w // 2, y + h_dim // 2
                roi_area = hsv_frame[cy-6:cy+6, cx-6:cx+6] 
                
                color_code = '?'
                if roi_area.size > 0:
                    avg_hsv = np.median(roi_area, axis=(0, 1))
                    color_code = self.get_color_name(avg_hsv)
                temp_face_grid.append(color_code)

                # Individual Boxes
                # Using a light blue/grey for the box outlines to match theme
                box_color = (230, 230, 240) 
                thickness = 3
                box_radius = 18 
                self.draw_rounded_rect(display_frame, (x, y), (x+w, y+h_dim), box_color, thickness, box_radius)
                
                # Indicators
                detected_color_name = self.char_to_color.get(color_code, 'text')
                fill_color = self.colors.get(detected_color_name, (128,128,128))
                cv2.circle(display_frame, (cx, cy), 16, fill_color, -1, cv2.LINE_AA)
                cv2.circle(display_frame, (cx, cy), 17, (255,255,255), 2, cv2.LINE_AA)

            # Action Button (Deep Space Glass)
            self.draw_glass_panel(display_frame, self.width - 320, 20, 300, 60, alpha=0.6, corner_radius=20)
            self.draw_text_centered(display_frame, "SPACE to Capture", self.width - 170, 50, 0.6, (255,255,255), 1)

            cv2.imshow('Rubiks Scanner', display_frame)

            key = cv2.waitKey(30) & 0xFF
            if key == ord('q'): break
            elif key == ord(' '):
                if '?' in temp_face_grid or 'X' in temp_face_grid:
                     print("Resolve '?' or 'X' before capturing.", file=sys.stderr)
                else:
                    self.cube_state[face_name] = temp_face_grid
                    print(f"Captured {face_name}", file=sys.stderr)
                    current_face_idx += 1
                    if current_face_idx >= 6: break
        
        self.cap.release()
        cv2.destroyAllWindows()
        return self.cube_state

if __name__ == "__main__":
    try:
        scanner = RubiksScanner()
        state = scanner.scan()
        if len(state) < 6:
            print(json.dumps({"error": "Scan incomplete"}))
        else:
            print(json.dumps(state))
    except Exception as e:
        print(json.dumps({"error": str(e)}))