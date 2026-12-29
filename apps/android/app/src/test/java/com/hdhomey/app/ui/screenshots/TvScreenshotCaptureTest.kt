package com.hdhomey.app.ui.screenshots

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.navigation.NavController
import com.hdhomey.app.data.model.Server
import com.hdhomey.app.domain.model.Channel
import com.hdhomey.app.domain.model.ChannelGuideDetail
import com.hdhomey.app.domain.model.ChannelWithMetadata
import com.hdhomey.app.domain.model.GuideProgram
import com.hdhomey.app.domain.model.NowNextGuide
import com.hdhomey.app.ui.account.AccountScreen
import com.hdhomey.app.ui.account.AccountUiState
import com.hdhomey.app.ui.account.AccountViewModel
import com.hdhomey.app.ui.auth.AuthenticationScreen
import com.hdhomey.app.ui.auth.AuthenticationUiState
import com.hdhomey.app.ui.auth.AuthenticationViewModel
import com.hdhomey.app.ui.channels.ChannelListScreen
import com.hdhomey.app.ui.channels.ChannelListUiState
import com.hdhomey.app.ui.channels.ChannelListViewModel
import com.hdhomey.app.ui.components.AsyncState
import com.hdhomey.app.ui.player.PlayerGuideSheet
import com.hdhomey.app.ui.player.PlayerScreen
import com.hdhomey.app.ui.player.PlayerUiState
import com.hdhomey.app.ui.player.PlayerViewModel
import com.hdhomey.app.ui.servers.AddServerScreen
import com.hdhomey.app.ui.servers.AddServerViewModel
import com.hdhomey.app.ui.servers.ServerListScreen
import com.hdhomey.app.ui.servers.ServerListViewModel
import com.hdhomey.app.ui.success.SuccessScreen
import com.hdhomey.app.ui.theme.HdHomeyTheme
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.io.FileOutputStream

@RunWith(RobolectricTestRunner::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [28], qualifiers = "w960dp-h540dp-land-television-xhdpi")
class TvScreenshotCaptureTest {

    @get:Rule
    val composeTestRule = createAndroidComposeRule<ComponentActivity>()

    private val outputDir = File("build/outputs/screenshots/tv")

    @Before
    fun setUp() {
        outputDir.mkdirs()
        if (!indexCleared) {
            File(outputDir, "index.txt").delete()
            indexCleared = true
        }
    }

    @Test
    fun zzIndexIncludesEveryRequiredScreenAndState() {
        val expected = listOf(
            "server-list/loading",
            "server-list/empty",
            "server-list/populated",
            "server-list/error",
            "add-server/initial",
            "add-server/validation-error",
            "add-server/connecting",
            "add-server/connection-error",
            "authentication/loading",
            "authentication/code-waiting",
            "authentication/expired",
            "authentication/error",
            "success/connected",
            "channel-list/loading",
            "channel-list/empty",
            "channel-list/error",
            "channel-list/success",
            "channel-list/hidden-section",
            "channel-list/search-result",
            "channel-list/no-results",
            "channel-list/offline",
            "account/populated",
            "player/resolution-error",
            "player/guide-sheet"
        )
        val lines = File(outputDir, "index.txt").readLines()
        val names = lines.map { line -> line.substringBefore('\t') }.toSet()
        expected.forEach { name ->
            assertTrue("Missing TV screenshot capture for $name", names.contains(name))
        }
        expected.forEach { name ->
            val fileLine = lines.firstOrNull { line -> line.startsWith("$name\t") }
            assertTrue("Missing index entry for $name", fileLine != null)
            val fileName = fileLine!!.split('\t')[1]
            val file = File(outputDir, fileName)
            assertTrue("Screenshot file missing for $name", file.exists() && file.length() > 1000)
        }
    }

    private fun capture(name: String): File {
        composeTestRule.waitForIdle()
        val view: View = composeTestRule.activity.findViewById(android.R.id.content)
        val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        view.draw(Canvas(bitmap))
        val file = File(outputDir, "$name.png")
        FileOutputStream(file).use { stream ->
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream)
        }
        assertTrue("$name capture was too small (${file.length()} bytes)", file.length() > 1000)
        assertTrue("$name output did not render at TV size: ${view.width}x${view.height}",
            view.width >= 1600 && view.height >= 900)
        return file
    }

    private fun record(name: String, file: File) {
        File(outputDir, "index.txt").appendText("$name\t${file.name}\t${file.length()}\n")
    }

    private fun navController(): NavController = mockk(relaxed = true)

    private fun serverListViewModel(flow: MutableStateFlow<AsyncState<List<Server>>>): ServerListViewModel =
        mockk<ServerListViewModel>(relaxed = true).apply {
            every { asyncState } returns flow.asStateFlow()
            every { getActiveServer() } returns null
        }

    private fun channels(): List<ChannelWithMetadata> = listOf(
        ChannelWithMetadata(
            channel = Channel(id = 1, tunerId = 1, number = "2.1", name = "Harness One", isHd = true),
            isFavorite = true,
            isHidden = false
        ),
        ChannelWithMetadata(
            channel = Channel(id = 2, tunerId = 1, number = "4.1", name = "Harness Two", isHd = true),
            isFavorite = false,
            isHidden = false
        ),
        ChannelWithMetadata(
            channel = Channel(id = 3, tunerId = 1, number = "7.1", name = "Harness Three", isHd = false),
            isFavorite = false,
            isHidden = true
        )
    )

    private fun channelListViewModel(flow: MutableStateFlow<ChannelListUiState>): ChannelListViewModel =
        mockk<ChannelListViewModel>(relaxed = true).apply {
            every { uiState } returns flow.asStateFlow()
        }

    private fun captureServerList(name: String, state: AsyncState<List<Server>>) {
        val flow = MutableStateFlow(state)
        composeTestRule.setContent {
            HdHomeyTheme {
                ServerListScreen(viewModel = serverListViewModel(flow), navController = navController())
            }
        }
        record("server-list/$name", capture("server-list-$name"))
    }

    @Test
    fun serverListLoading() = captureServerList("loading", AsyncState.Loading)

    @Test
    fun serverListEmpty() = captureServerList("empty", AsyncState.Success(emptyList()))

    @Test
    fun serverListPopulated() = captureServerList(
        "populated",
        AsyncState.Success(
            listOf(
                Server(
                    id = "1",
                    name = "harness",
                    url = "http://hd-homey.local:3000",
                    jwt = "token",
                    expiresAt = System.currentTimeMillis() + 86_400_000L,
                    username = "alice",
                    userRole = "admin"
                ),
                Server(id = "2", name = "pending-server", url = "http://10.0.0.2:3000")
            )
        )
    )

    @Test
    fun serverListError() = captureServerList(
        "error",
        AsyncState.Error(message = "Failed to load servers")
    )

    @Test
    fun addServerInitial() {
        val viewModel: AddServerViewModel = mockk<AddServerViewModel>(relaxed = true).apply {
            every { connectionState } returns MutableStateFlow<AsyncState<Boolean>>(AsyncState.Success(false)).asStateFlow()
            every { serverSavedEvents } returns MutableSharedFlow<String>()
        }
        composeTestRule.setContent {
            HdHomeyTheme {
                AddServerScreen(viewModel = viewModel, navController = navController())
            }
        }
        record("add-server/initial", capture("add-server-initial"))
    }

    @Test
    fun addServerValidationError() {
        val viewModel: AddServerViewModel = mockk<AddServerViewModel>(relaxed = true).apply {
            every { connectionState } returns MutableStateFlow<AsyncState<Boolean>>(AsyncState.Success(false)).asStateFlow()
            every { serverSavedEvents } returns MutableSharedFlow<String>()
        }
        composeTestRule.setContent {
            HdHomeyTheme {
                AddServerScreen(viewModel = viewModel, navController = navController())
            }
        }
        composeTestRule.onNodeWithText("Connect").performClick()
        composeTestRule.onNodeWithText("Server name is required").assertExists()
        record("add-server/validation-error", capture("add-server-validation-error"))
    }

    @Test
    fun addServerConnectingAndConnectionError() {
        val connectionFlow = MutableStateFlow<AsyncState<Boolean>>(AsyncState.Success(false))
        val viewModel: AddServerViewModel = mockk<AddServerViewModel>(relaxed = true).apply {
            every { connectionState } returns connectionFlow.asStateFlow()
            every { serverSavedEvents } returns MutableSharedFlow<String>()
            every { validateUrl(any()) } returns null
        }
        composeTestRule.setContent {
            HdHomeyTheme {
                AddServerScreen(viewModel = viewModel, navController = navController())
            }
        }
        composeTestRule.onNodeWithTag("server_name_field").performTextInput("harness")
        composeTestRule.onNodeWithTag("server_url_field").performTextReplacement("http://10.0.2.2:1")
        composeTestRule.onNodeWithText("Connect").performClick()
        connectionFlow.value = AsyncState.Loading
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithText("Testing connection", substring = true).assertExists()
        record("add-server/connecting", capture("add-server-connecting"))
        connectionFlow.value = AsyncState.Error(message = "Could not reach server")
        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithText("Could not reach server").assertExists()
        record("add-server/connection-error", capture("add-server-connection-error"))
    }

    private fun captureAuthentication(name: String, state: AuthenticationUiState) {
        val flow = MutableStateFlow(state)
        val viewModel: AuthenticationViewModel = mockk<AuthenticationViewModel>(relaxed = true).apply {
            every { uiState } returns flow.asStateFlow()
        }
        composeTestRule.setContent {
            HdHomeyTheme {
                AuthenticationScreen(
                    serverId = "server-1",
                    serverName = "harness",
                    viewModel = viewModel
                )
            }
        }
        record("authentication/$name", capture("authentication-$name"))
    }

    @Test
    fun authenticationLoading() = captureAuthentication("loading", AuthenticationUiState())

    @Test
    fun authenticationCodeWaiting() = captureAuthentication(
        "code-waiting",
        AuthenticationUiState(
            deviceCode = "ABC123",
            qrCodeBitmap = Bitmap.createBitmap(100, 100, Bitmap.Config.ARGB_8888),
            expiresAt = System.currentTimeMillis() + 300_000L,
            isPolling = true
        )
    )

    @Test
    fun authenticationExpired() = captureAuthentication(
        "expired",
        AuthenticationUiState(
            deviceCode = "ABC123",
            isExpired = true,
            errorMessage = "The code has expired. Please try again."
        )
    )

    @Test
    fun authenticationError() = captureAuthentication(
        "error",
        AuthenticationUiState(errorMessage = "Could not generate device code")
    )

    @Test
    fun successConnected() {
        composeTestRule.setContent {
            HdHomeyTheme {
                SuccessScreen(
                    serverName = "harness",
                    serverId = "server-1",
                    navController = navController()
                )
            }
        }
        record("success/connected", capture("success-connected"))
    }

    private fun captureChannelList(name: String, state: ChannelListUiState) {
        val flow = MutableStateFlow(state)
        composeTestRule.setContent {
            HdHomeyTheme {
                ChannelListScreen(viewModel = channelListViewModel(flow), navController = navController())
            }
        }
        record("channel-list/$name", capture("channel-list-$name"))
    }

    @Test
    fun channelListLoading() = captureChannelList("loading", ChannelListUiState.Loading)

    @Test
    fun channelListEmpty() = captureChannelList("empty", ChannelListUiState.Empty)

    @Test
    fun channelListError() = captureChannelList(
        "error",
        ChannelListUiState.Error(message = "Failed to load channels", isRetryable = true)
    )

    @Test
    fun channelListSuccess() = captureChannelList(
        "success",
        ChannelListUiState.Success(
            channels = channels(),
            tunerName = "Harness Tuner",
            guide = guideFixture()
        )
    )

    private fun guideFixture(): Map<String, NowNextGuide> {
        val nowSeconds = System.currentTimeMillis() / 1000
        return mapOf(
            "2.1" to NowNextGuide(
                now = GuideProgram("Evening News Tonight", nowSeconds - 900, nowSeconds + 1800),
                next = GuideProgram("Late Show With Guests", nowSeconds + 1800, nowSeconds + 5400)
            )
        )
    }

    @Test
    fun channelListHiddenSection() = captureChannelList(
        "hidden-section",
        ChannelListUiState.Success(channels = channels(), tunerName = "Harness Tuner", showHidden = true)
    )

    @Test
    fun channelListSearchResult() = captureChannelList(
        "search-result",
        ChannelListUiState.Success(channels = channels(), tunerName = "Harness Tuner", searchQuery = "one")
    )

    @Test
    fun channelListNoResults() = captureChannelList(
        "no-results",
        ChannelListUiState.Success(channels = channels(), tunerName = "Harness Tuner", searchQuery = "zzz")
    )

    @Test
    fun channelListOffline() = captureChannelList(
        "offline",
        ChannelListUiState.Success(channels = channels(), tunerName = "Harness Tuner", isOffline = true)
    )

    @Test
    fun accountPopulated() {
        val flow = MutableStateFlow(
            AccountUiState(
                serverName = "harness",
                serverUrl = "http://hd-homey.local:3000",
                username = "harness",
                userRole = "admin"
            )
        )
        val viewModel: AccountViewModel = mockk<AccountViewModel>(relaxed = true).apply {
            every { uiState } returns flow.asStateFlow()
        }
        composeTestRule.setContent {
            HdHomeyTheme {
                AccountScreen(viewModel = viewModel)
            }
        }
        record("account/populated", capture("account-populated"))
    }

    companion object {
        private var indexCleared = false
    }

    @Test
    fun playerResolutionError() {
        val flow = MutableStateFlow<PlayerUiState>(PlayerUiState.Loading)
        val viewModel: PlayerViewModel = mockk<PlayerViewModel>(relaxed = true).apply {
            every { uiState } returns flow.asStateFlow()
        }
        composeTestRule.setContent {
            HdHomeyTheme {
                PlayerScreen(
                    channelId = "invalid",
                    channelName = "Harness One",
                    viewModel = viewModel
                )
            }
        }
        composeTestRule.onNodeWithText("Invalid channel ID").assertExists()
        record("player/resolution-error", capture("player-resolution-error"))
    }

    @Test
    fun playerGuideSheet() {
        val nowSeconds = System.currentTimeMillis() / 1000
        val detail = ChannelGuideDetail(
            now = GuideProgram(
                title = "Evening News Tonight",
                startEpochSeconds = nowSeconds - 900,
                stopEpochSeconds = nowSeconds + 1800,
                episodeNumber = "S01E06",
                episodeTitle = "Headlines Tonight",
                synopsis = "The day in review for the whole region, with weather and sports.",
                genres = listOf("Drama", "News")
            ),
            next = GuideProgram(
                title = "Late Show With Guests",
                startEpochSeconds = nowSeconds + 1800,
                stopEpochSeconds = nowSeconds + 5400
            )
        )
        composeTestRule.setContent {
            HdHomeyTheme {
                // Stand-in for the playing video surface with controls visible:
                // channel label at top, guide sheet over the bottom of the screen.
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(Color.Black)
                ) {
                    Text(
                        text = "Harness One",
                        color = Color.White,
                        modifier = Modifier
                            .align(Alignment.TopStart)
                            .padding(48.dp)
                    )
                    Box(
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(start = 48.dp, end = 48.dp, bottom = 48.dp)
                    ) {
                        PlayerGuideSheet(detail = detail, nowMs = System.currentTimeMillis())
                    }
                }
            }
        }
        composeTestRule.onNodeWithText("Evening News Tonight").assertExists()
        record("player/guide-sheet", capture("player-guide-sheet"))
    }
}
