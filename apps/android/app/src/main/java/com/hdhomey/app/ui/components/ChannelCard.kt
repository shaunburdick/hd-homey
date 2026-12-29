package com.hdhomey.app.ui.components

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Tv
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.hdhomey.app.ui.theme.HdHomeyBlue
import com.hdhomey.app.ui.theme.SurfaceDark
import com.hdhomey.app.ui.theme.TextDisabled
import com.hdhomey.app.ui.theme.TextPrimary
import com.hdhomey.app.ui.theme.TextSecondary

/**
 * A reusable card composable for displaying a channel item in a channel list.
 *
 * Supports both phone and Android TV form factors:
 * - **Phone**: 8dp card corner radius, clickable with ripple
 * - **TV**: 12dp card corner radius, D-pad focus with elevation change
 *
 * Layout (row-based, left to right):
 * 1. Channel number — bold 32sp
 * 2. Channel logo — 40dp×40dp circular `AsyncImage` (Coil), fallback [Icons.Default.Tv]
 * 3. Channel name — bold 16sp, single-line ellipsized
 * 4. HD badge — accent-blue chip with "HD" label (only when [isHd] is true)
 * 5. Favorite star — toggleable [IconButton] with filled/outline star icons
 *
 * @param channelNumber  The guide number string (e.g., "2.1", "4.2")
 * @param channelName    The display name of the channel (e.g., "CBS", "NBC")
 * @param isHd           Whether the channel broadcasts in HD
 * @param isFavorite     Whether the user has favourited this channel
 * @param logoUrl        Optional URL for the channel logo image
 * @param onFavoriteToggle  Callback invoked when the favourite star is tapped; null disables the control
 * @param onClick        Callback invoked when the card body is tapped
 * @param modifier       Optional [Modifier] applied to the root card
 * @param isHidden       Whether the channel is currently hidden
 * @param isReadOnly     Whether preference controls are disabled (for example offline)
 * @param onHideToggle   Callback invoked when the hide/unhide control is tapped; null disables the control
 * @param providedFocusRequester Optional requester for the card focus target when owned by a parent list
 * @param nowProgrammeTitle Title of the programme airing now, from the deferred guide (SPEC-019); null shows no guide lines
 * @param nextProgrammeTitle Title of the next programme, from the deferred guide; null shows no next line
 * @param nowProgress Fraction (0..1) of the current programme elapsed; null shows no progress bar
 */
@Composable
fun ChannelCard(
    channelNumber: String,
    channelName: String,
    isHd: Boolean,
    isFavorite: Boolean,
    logoUrl: String?,
    onFavoriteToggle: (() -> Unit)?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    isHidden: Boolean = false,
    isReadOnly: Boolean = false,
    onHideToggle: (() -> Unit)? = null,
    providedFocusRequester: FocusRequester? = null,
    nowProgrammeTitle: String? = null,
    nextProgrammeTitle: String? = null,
    nowProgress: Float? = null
) {
    val isTv = LocalConfiguration.current.uiMode and
        Configuration.UI_MODE_TYPE_MASK == Configuration.UI_MODE_TYPE_TELEVISION
    val cornerRadius = if (isTv) 12.dp else 8.dp
    var isFocused by remember { mutableStateOf(false) }
    val defaultCardFocusRequester = remember { FocusRequester() }
    val cardFocusRequester = providedFocusRequester ?: defaultCardFocusRequester
    val favoriteFocusRequester = remember { FocusRequester() }
    val hideFocusRequester = remember { FocusRequester() }

    Card(
        onClick = onClick,
        modifier = modifier
            .fillMaxWidth()
            .focusRequester(cardFocusRequester)
            .then(
                if (isTv) {
                    Modifier
                        .onFocusChanged { isFocused = it.isFocused }
                        .onPreviewKeyEvent { event ->
                            if (isFocused && event.type == KeyEventType.KeyDown && event.key == Key.DirectionRight) {
                                favoriteFocusRequester.requestFocus()
                                true
                            } else {
                                false
                            }
                        }
                } else {
                    Modifier
                }
            ),
        shape = RoundedCornerShape(cornerRadius),
        colors = CardDefaults.cardColors(
            containerColor = SurfaceDark
        ),
        elevation = CardDefaults.cardElevation(
            defaultElevation = if (isTv && isFocused) 8.dp else 2.dp
        )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            // 1. Channel number — bold 32sp
            Text(
                text = channelNumber,
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                fontSize = 32.sp,
                color = TextPrimary,
                modifier = Modifier.width(64.dp)
            )

            // 2. Channel logo — 40dp×40dp circular AsyncImage with fallback
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(SurfaceDark, CircleShape),
                contentAlignment = Alignment.Center
            ) {
                if (logoUrl != null) {
                    AsyncImage(
                        model = logoUrl,
                        contentDescription = channelName,
                        modifier = Modifier.fillMaxSize(),
                        contentScale = ContentScale.Crop,
                    )
                } else {
                    Icon(
                        imageVector = Icons.Default.Tv,
                        contentDescription = channelName,
                        modifier = Modifier.size(24.dp),
                        tint = TextSecondary
                    )
                }
            }

            // 3. Channel name (with deferred now/next guide lines below it) —
            // bold 16sp, ellipsize=end, maxLines=1
            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(start = 12.dp, end = 8.dp)
            ) {
                Text(
                    text = channelName,
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.Bold,
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.fillMaxWidth()
                )
                if (nowProgrammeTitle != null) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 4.dp)
                            .testTag("guide_now_$channelNumber")
                    ) {
                        Text(
                            text = nowProgrammeTitle,
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Medium,
                            color = TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.fillMaxWidth()
                        )
                        if (nowProgress != null) {
                            val clampedProgress = nowProgress.coerceIn(0f, 1f)
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 4.dp)
                                    .background(TextSecondary.copy(alpha = 0.35f), RoundedCornerShape(2.dp))
                                    .semantics {
                                        progressBarRangeInfo =
                                            ProgressBarRangeInfo(clampedProgress, 0f..1f)
                                    }
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth(clampedProgress)
                                        .height(4.dp)
                                        .background(HdHomeyBlue, RoundedCornerShape(2.dp))
                                )
                            }
                        }
                        if (nextProgrammeTitle != null) {
                            Text(
                                text = "Next: $nextProgrammeTitle",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 2.dp)
                            )
                        }
                    }
                }
            }

            // 4. HD badge — accent chip with "HD" text
            if (isHd) {
                Box(
                    modifier = Modifier
                        .background(
                            color = HdHomeyBlue,
                            shape = RoundedCornerShape(4.dp)
                        )
                        .padding(horizontal = 6.dp, vertical = 2.dp)
                ) {
                    Text(
                        text = "HD",
                        color = Color.White,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }

            // 5. Favorite star toggle
            val favoriteEnabled = !isReadOnly && onFavoriteToggle != null
            IconButton(
                onClick = { onFavoriteToggle?.invoke() },
                enabled = favoriteEnabled,
                modifier = Modifier
                    .focusRequester(favoriteFocusRequester)
                    .then(
                        if (isTv) {
                            Modifier.onPreviewKeyEvent { event ->
                                if (event.type != KeyEventType.KeyDown) {
                                    return@onPreviewKeyEvent false
                                }
                                when (event.key) {
                                    Key.DirectionLeft -> {
                                        cardFocusRequester.requestFocus()
                                        true
                                    }
                                    Key.DirectionRight -> {
                                        hideFocusRequester.requestFocus()
                                        true
                                    }
                                    else -> false
                                }
                            }
                        } else {
                            Modifier
                        }
                    )
            ) {
                Icon(
                    imageVector = if (isFavorite) Icons.Default.Star else Icons.Outlined.StarBorder,
                    contentDescription = if (isFavorite) {
                        "Remove $channelName from favorites"
                    } else {
                        "Add $channelName to favorites"
                    },
                    tint = when {
                        !favoriteEnabled -> TextDisabled
                        isFavorite -> HdHomeyBlue
                        else -> TextSecondary
                    }
                )
            }

            // 6. Hide/unhide toggle
            val hideEnabled = !isReadOnly && onHideToggle != null
            IconButton(
                onClick = { onHideToggle?.invoke() },
                enabled = hideEnabled,
                modifier = Modifier
                    .focusRequester(hideFocusRequester)
                    .then(
                        if (isTv) {
                            Modifier.onPreviewKeyEvent { event ->
                                if (event.type != KeyEventType.KeyDown) {
                                    return@onPreviewKeyEvent false
                                }
                                when (event.key) {
                                    Key.DirectionLeft -> {
                                        favoriteFocusRequester.requestFocus()
                                        true
                                    }
                                    Key.DirectionRight -> {
                                        cardFocusRequester.requestFocus()
                                        true
                                    }
                                    else -> false
                                }
                            }
                        } else {
                            Modifier
                        }
                    )
            ) {
                Icon(
                    imageVector = if (isHidden) {
                        Icons.Default.Visibility
                    } else {
                        Icons.Default.VisibilityOff
                    },
                    contentDescription = if (isHidden) {
                        "Unhide $channelName"
                    } else {
                        "Hide $channelName"
                    },
                    tint = if (hideEnabled) TextSecondary else TextDisabled
                )
            }
        }
    }
}
